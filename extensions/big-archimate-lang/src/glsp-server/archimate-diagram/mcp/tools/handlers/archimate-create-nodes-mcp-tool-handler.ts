import { ApplyLabelEditOperation, CreateNodeOperation, GModelElement } from '@eclipse-glsp/server';
import {
   CreateNodesInput,
   CreateNodesOutputSchema,
   ElementIdentity,
   formatNoticeList,
   McpDiagramScopedInputSchema,
   McpToolResult,
   OperationMcpDiagramToolHandler
} from '@eclipse-glsp/server-mcp';
import { injectable } from 'inversify';
import * as z from 'zod/v4';

/** Single node-creation entry. Strict so an LLM-typoed field surfaces as a validation error instead of being silently dropped. */
export const ArchiMateCreateNodeSpecSchema = z.strictObject({
   elementTypeId: z
      .string()
      .describe(
         'Element type ID (e.g., `node:business-actor`, `node:application-service`). ' +
            'Use the `element-types` tool to discover valid IDs.'
      ),
   text: z.string().optional().describe('Label text to use in case the given element type allows for labels.'),
   containerId: z
      .string()
      .optional()
      .describe('ID of the grouping element you want to add the node to. If not provided, node is not added to any grouping.')
});

export const ArchiMateCreateNodesInputSchema = McpDiagramScopedInputSchema.extend({
   nodes: z.array(ArchiMateCreateNodeSpecSchema).min(1).describe('Array of nodes to create. Must include at least one node.')
});
export type ArchiMateCreateNodesInput = z.infer<typeof ArchiMateCreateNodesInputSchema>;

/**
 * This is the virtually the same as the default `CreateNodesMcpToolHandler`. Only the optional containerId
 * and args were removed from the inputSchema, description, and the createResult method to avoid unnecessary
 * confusion for the LLM, since those aren't needed in bigArchiMate's GLSP-MCP-server.
 */
@injectable()
export class ArchiMateCreateNodesMcpToolHandler extends OperationMcpDiagramToolHandler<ArchiMateCreateNodesInput> {
   static readonly NAME = 'create-nodes';
   readonly name = ArchiMateCreateNodesMcpToolHandler.NAME;
   override readonly title = 'Create Diagram Nodes';
   readonly description =
      'Create one or multiple new nodes in the diagram . ' +
      'Always call `layout` at the end of a turn after adding new nodes to the diagram.' +
      'Each node descriptor needs an `elementTypeId` (from `element-types`); ' +
      '`text` is optional. ' +
      'This operation modifies the diagram state and requires user approval.';
   readonly inputSchema = ArchiMateCreateNodesInputSchema;
   override readonly outputSchema = CreateNodesOutputSchema;

   protected async createResult({ nodes }: CreateNodesInput): Promise<McpToolResult> {
      let beforeIds = this.modelState.index.allIds();

      const errors: string[] = [];
      const warnings: string[] = [];
      const createdNodes: ElementIdentity[] = [];
      let dispatchedOperations = 0;
      // Sequential — each iteration must isolate its own creation in the post-dispatch diff.
      for (const node of nodes) {
         const { elementTypeId, text } = node;
         const containerId = node.containerId ? this.aliasService.lookup(node.containerId) : undefined;

         // Surface as `position` (matches element properties) rather than core's `location` for AI-facing API consistency.
         const operation = CreateNodeOperation.create(elementTypeId, { containerId });
         await this.actionDispatcher.dispatch(operation);
         dispatchedOperations++;

         const afterIds = this.modelState.index.allIds();
         const knownIds = new Set(beforeIds);
         const newElements = afterIds
            .filter(id => !knownIds.has(id))
            .map(id => this.modelState.index.find(id))
            .filter((element): element is GModelElement => element !== undefined);
         // Fall back to the first new element: the built type may differ from the requested
         // `elementTypeId` (type hint vs. concrete GModel type). `allIds()` is pre-order, so the
         // first entry is the created element itself rather than one of its new children.
         const typeMatches = newElements.filter(element => element.type === elementTypeId);
         const newElement = typeMatches[0] ?? newElements[0];
         if (newElements.length > 1 && typeMatches.length !== 1) {
            this.logger.warn(`Ambiguous creation result for '${elementTypeId}': picked '${newElement?.id}' among new elements`);
         }
         beforeIds = afterIds;

         // Operations don't surface failure directly — infer from absence of a new id of the requested type.
         if (!newElement) {
            errors.push(`Node creation likely failed because no new element ID was found for input: ${JSON.stringify(node)}`);
            continue;
         }

         if (text) {
            const labelId = this.labelProvider.getLabel(newElement)?.id;
            if (labelId) {
               await this.actionDispatcher.dispatch(ApplyLabelEditOperation.create({ labelId, text }));
               dispatchedOperations++;
            } else {
               warnings.push(`Ignored \`text\` for '${elementTypeId}' — this element type has no editable label.`);
            }
         }

         const describedElement = this.describeElement(newElement.id);
         if (!describedElement) {
            errors.push(
               `Node creation likely failed because the created element could not be fetched from the source model: ${JSON.stringify(node)}`
            );
            continue;
         }
         createdNodes.push(describedElement);
      }

      const successListStr = createdNodes
         .map(({ id, elementTypeId, label }) => `- ${label ? `'${label}' ` : ''}${elementTypeId} (${id})`)
         .join('\n');
      // Per-input errors / warnings are surfaced in `errors` / `warnings`; the call itself still
      // succeeds — rolling back partial creates would require operation-level transactions.
      return this.success(
         `Successfully created ${createdNodes.length} node(s) (in ${dispatchedOperations} commands):\n${successListStr}` +
            formatNoticeList('errors', errors) +
            formatNoticeList('warnings', warnings),
         { createdNodes, dispatchedCommands: dispatchedOperations, errors, warnings }
      );
   }
}
