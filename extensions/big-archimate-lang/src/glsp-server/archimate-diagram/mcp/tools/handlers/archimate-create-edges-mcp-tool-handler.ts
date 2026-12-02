import {
   ARCHIMATE_CONCEPT_TYPE_MAP,
   ARCHIMATE_RELATION_TYPE_MAP,
   ElementType,
   isElementType,
   relationTypes
} from '@big-archimate/protocol';
import { CreateEdgeOperation, DiagramConfiguration, GModelElement } from '@eclipse-glsp/server';
import {
   CreateEdgesMcpToolHandler,
   dispatchedCommands,
   formatNoticeList,
   McpDiagramScopedInputSchema,
   McpIdAliasService,
   McpToolResult,
   OperationMcpDiagramToolHandler
} from '@eclipse-glsp/server-mcp';
import { inject, injectable } from 'inversify';
import * as z from 'zod/v4';
import { JunctionType, RelationType } from '../../../../../language-server/generated/ast.js';
import { RelationValidator } from '../../../../../language-server/util/validation/relation-validator.js';
import { ArchiMateMcpIdAliasService } from '../../archimate-mcp-id-alias-service.js';

export const ArchimateConceptIdentitySchema = z.object({
   id: z.string().describe('Aliased concept id.'),
   conceptTypeId: z.string().describe('Concept type id (e.g. `Business_Actor`, `Rel_Association`).'),
   label: z.string().optional().describe('Primary label text, when the concept has one.')
});
export type ArchimateConceptIdentity = z.infer<typeof ArchimateConceptIdentitySchema>;

/** Single edge-creation entry. Strict so an LLM-typoed field surfaces as a validation error instead of being silently dropped. */
const ArchimateCreateEdgeSpecSchema = z.strictObject({
   relationTypeId: z
      .string()
      .describe(
         'Relation type ID (e.g., `Rel_Association`, `Rel_Composition`, `Rel_Assignment`). ' +
            'Use the `concept-types` tool to discover valid IDs.'
      ),
   sourceConceptId: z.string().describe('ID of the source concept (must exist in the diagram)'),
   targetConceptId: z.string().describe('ID of the target concept (must exist in the diagram)')
});

const ArchimateCreateEdgesInputSchema = McpDiagramScopedInputSchema.extend({
   relations: z.array(ArchimateCreateEdgeSpecSchema).min(1).describe('Array of relations to create. Must include at least one relation.'),
   dryRun: z
      .boolean()
      .optional()
      .describe(
         'When true, validate each edge against the type-hint rules without creating anything; returns per-edge `validationResults`.'
      )
});

type ArchimateCreateEdgesInput = z.infer<typeof ArchimateCreateEdgesInputSchema>;
type ArchimateEdgeInput = ArchimateCreateEdgesInput['relations'][number];

const ArchiMateCreateEdgesValidationResultSchema = z.object({
   relationTypeId: z.string(),
   sourceConceptId: z.string(),
   targetConceptId: z.string(),
   isValid: z.boolean(),
   reason: z.string().optional().describe('Brief reason explaining the verdict (always present when `isValid: false`).')
});

const ArchiMateCreateEdgesOutputSchema = z.object({
   createdRelations: z
      .array(ArchimateConceptIdentitySchema)
      .describe('Identity of each relation successfully created. Empty in `dryRun` mode.'),
   dispatchedCommands,
   errors: z.array(z.string()).describe('Per-input failure messages; absent or empty when every input succeeded.'),
   validationResults: z
      .array(ArchiMateCreateEdgesValidationResultSchema)
      .optional()
      .describe('Per-input validation results. Present only in `dryRun` mode.')
});

type ValidationResult = z.infer<typeof ArchiMateCreateEdgesValidationResultSchema>;
type ArchiMateCreateEdgesOutput = z.infer<typeof ArchiMateCreateEdgesOutputSchema>;

/**
 * In large part a copy of the default CreateEdgesMcpToolhandler whose main prupose
 * is to fix edge validation and add a more detailed response when validation fails.
 */
@injectable()
export class ArchiMateCreateEdgesMcpToolHandler extends OperationMcpDiagramToolHandler<
   ArchimateCreateEdgesInput,
   ArchiMateCreateEdgesOutput
> {
   static readonly NAME = 'create-relations';
   readonly name = CreateEdgesMcpToolHandler.NAME;
   override readonly title = 'Create Diagram Relations';
   readonly description =
      'Create one or multiple new relations connecting two concepts in the diagram. ' +
      'Set `dryRun: true` to validate proposed relations (per the diagram-type type-hint rules) ' +
      'without creating anything; the result then carries per-relation `validationResults`. ' +
      'Without `dryRun`, this operation modifies the diagram state and requires user approval. ' +
      'Use the `concept-types` tool to discover valid relation type IDs.';
   readonly inputSchema = ArchimateCreateEdgesInputSchema;
   override readonly outputSchema = ArchiMateCreateEdgesOutputSchema;

   @inject(McpIdAliasService)
   protected override readonly aliasService: ArchiMateMcpIdAliasService;

   @inject(DiagramConfiguration)
   protected diagramConfiguration: DiagramConfiguration;

   protected async createResult({ relations, dryRun }: ArchimateCreateEdgesInput): Promise<McpToolResult> {
      if (dryRun) {
         return this.runDryRun(relations);
      }
      return this.runCreate(relations);
   }

   protected async runCreate(edges: ArchimateEdgeInput[]): Promise<McpToolResult> {
      let beforeIds = this.modelState.index.allIds();

      const errors: string[] = [];
      const createdEdges: ArchimateConceptIdentity[] = [];
      let dispatchedOperations = 0;
      // Sequential — each iteration must isolate its own creation in the post-dispatch diff.
      for (const edge of edges) {
         const elementTypeId = this.aliasService.lookupElementType(edge.relationTypeId);
         const sourceElementId = this.aliasService.lookup(edge.sourceConceptId);
         const targetElementId = this.aliasService.lookup(edge.targetConceptId);

         const source = this.modelState.index.find(sourceElementId);
         if (!source) {
            errors.push(`Source element not found: ${edge.sourceConceptId}`);
            continue;
         }
         const target = this.modelState.index.find(targetElementId);
         if (!target) {
            errors.push(`Target element not found: ${edge.targetConceptId}`);
            continue;
         }

         const validationResult = this.validateArchiMateRelation(elementTypeId, source, target);
         if (!validationResult.isValid) {
            errors.push(validationResult.reason!);
            continue;
         }

         const operation = CreateEdgeOperation.create({ elementTypeId, sourceElementId, targetElementId });
         await this.actionDispatcher.dispatch(operation);
         dispatchedOperations++;

         const afterIds = this.modelState.index.allIds();
         const newIds = afterIds.filter(id => !beforeIds.includes(id));
         const newElements = newIds.map(id => this.modelState.index.find(id)).filter(element => element?.type === elementTypeId);
         const newElement = newElements[0];
         if (newElements.length > 1) {
            this.logger.warn('More than 1 new element created');
         }
         beforeIds = afterIds;

         // Operations don't surface failure directly — infer from absence of a new id of the requested type.
         if (!newElement) {
            errors.push(`Relation creation likely failed because no new relation ID was found for input: ${JSON.stringify(edge)}`);
            continue;
         }

         const describedElement = this.describeResolvedElement(newElement);
         const describedRelation = {
            id: describedElement.id,
            conceptTypeId: this.aliasService.aliasElementType(describedElement.elementTypeId),
            label: describedElement.label
         };
         createdEdges.push(describedRelation);
      }

      const successListStr = createdEdges.map(({ id, conceptTypeId }) => `- ${conceptTypeId} (${id})`).join('\n');
      // Per-input errors are surfaced in `errors`;
      // the call itself still succeeds — rolling back partial creates would require operation-level transactions.
      return this.success(
         `Successfully created ${
            createdEdges.length
         } relation(s) (in ${dispatchedOperations} commands):\n${successListStr}${formatNoticeList('errors', errors)}`,
         { createdRelations: createdEdges, dispatchedCommands: dispatchedOperations, errors }
      );
   }

   protected runDryRun(edges: ArchimateEdgeInput[]): McpToolResult {
      const validationResults: ValidationResult[] = edges.map(edge => this.validateEdge(edge));
      const validCount = validationResults.filter(result => result.isValid).length;
      const summary =
         `Dry run: validated ${edges.length} relation(s); ${validCount} would be accepted, ${edges.length - validCount} rejected.\n` +
         validationResults
            .map(
               result =>
                  `- ${result.relationTypeId} ${result.sourceConceptId} → ${result.targetConceptId}: ` +
                  `${result.isValid ? 'valid' : `invalid (${result.reason})`}`
            )
            .join('\n');
      return this.success(summary, { createdRelations: [], dispatchedCommands: 0, errors: [], validationResults });
   }

   /** Mirrors `RequestCheckEdgeAction`: existence check, then dynamic-hint → checker; static or unknown edgeType → valid. */
   protected validateEdge(edge: ArchimateEdgeInput): ValidationResult {
      const elementTypeId = this.aliasService.lookupElementType(edge.relationTypeId);
      const sourceRealId = this.aliasService.lookup(edge.sourceConceptId);
      const targetRealId = this.aliasService.lookup(edge.targetConceptId);
      const echo: Pick<ValidationResult, 'relationTypeId' | 'sourceConceptId' | 'targetConceptId'> = {
         relationTypeId: edge.relationTypeId,
         sourceConceptId: edge.sourceConceptId,
         targetConceptId: edge.targetConceptId
      };

      const source = this.modelState.index.find(sourceRealId);
      if (!source) {
         return { ...echo, isValid: false, reason: `Source element not found: ${edge.sourceConceptId}` };
      }
      const target = this.modelState.index.find(targetRealId);
      if (!target) {
         return { ...echo, isValid: false, reason: `Target element not found: ${edge.targetConceptId}` };
      }

      const hasDynamicHint = this.diagramConfiguration.edgeTypeHints.some(hint => hint.elementTypeId === elementTypeId && hint.dynamic);
      if (!hasDynamicHint) {
         return { ...echo, isValid: true, reason: 'no dynamic edge-type hint — static hints apply' };
      }

      const validationResult = this.validateArchiMateRelation(elementTypeId, source, target);

      return {
         ...echo,
         isValid: validationResult.isValid,
         reason: validationResult.reason
      };
   }

   protected validateArchiMateRelation(
      elementTypeId: string,
      source: GModelElement,
      target: GModelElement
   ): { isValid: boolean; reason?: string } {
      const isValid = false;

      const relationType = ARCHIMATE_RELATION_TYPE_MAP.getReverse(elementTypeId);
      const sourceType = ARCHIMATE_CONCEPT_TYPE_MAP.getReverse(source.type);
      const targetType = ARCHIMATE_CONCEPT_TYPE_MAP.getReverse(target.type);
      const sourceAliasId = this.aliasService.alias(source.id);
      const targetAliasId = this.aliasService.alias(target.id);

      /**
       * According to the ArchiMate 3.2 specification, an edge can actually be the source or target of another edge.
       * (e.g., A "Flow"-Edge is connected with an "Artifact"-Node via an "Association"-Edge. )
       * However, this is not yet possible in bigArchiMate. As soon as it is implemented, this validation should be removed.
       * For now, we return an error if the source or target is an edge.
       */
      if (relationTypes.includes(sourceType as RelationType)) {
         const reason =
            'Invalid relation source: An relation cannot be the source of an relation. ' +
            'Only elements and junctions can be the source in bigArchiMate.';
         return { isValid, reason };
      }

      if (relationTypes.includes(targetType as RelationType)) {
         const reason =
            'Invalid relation target: An relation cannot be the target of an relation. ' +
            'Only elements and junctions can be the target in bigArchiMate.';
         return { isValid, reason };
      }

      if (!RelationValidator.isValidSource(relationType, sourceType as ElementType | JunctionType)) {
         const reason = `Invalid relation source: ${
            isElementType(sourceType) ? `Element of type \`${sourceType}\`` : 'Junction'
         } with ID \`${sourceAliasId}\` cannot be assigned as a source to an relation of type \`${relationType}\`.`;
         return { isValid, reason };
      }

      if (
         !RelationValidator.isValidTarget(relationType, sourceType as ElementType | JunctionType, targetType as ElementType | JunctionType)
      ) {
         const reason =
            `Invalid relation target: ${
               isElementType(targetType) ? `Element of type \`${targetType}\`` : 'Junction'
            } with ID \`${targetAliasId}\` cannot be assigned as a target to an relation of type \`${relationType}\` ` +
            `with source element of type \`${sourceType}\`.`;
         return { isValid, reason };
      }

      return { isValid: true };
   }
}
