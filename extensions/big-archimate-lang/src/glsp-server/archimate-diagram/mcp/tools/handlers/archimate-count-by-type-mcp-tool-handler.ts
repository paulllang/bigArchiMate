import { ARCHIMATE_CONCEPT_TYPE_MAP } from '@big-archimate/protocol';
import {
   AbstractMcpDiagramToolHandler,
   CountElementsInput,
   CountElementsInputSchema,
   McpIdAliasService,
   McpToolResult
} from '@eclipse-glsp/server-mcp';
import { inject, injectable } from 'inversify';
import * as z from 'zod/v4';
import { ArchiMateMcpIdAliasService } from '../../archimate-mcp-id-alias-service.js';

const ArchiMateCountByTypeOutputSchema = z.object({
   total: z.number().describe('Total concept count across the diagram.'),
   countsByType: z.record(z.string(), z.number().int()).describe('Concept count grouped by concept type.')
});
type ArchiMateCountByTypeOutput = z.infer<typeof ArchiMateCountByTypeOutputSchema>;

/**
 * This is basically a copy of the generic `CountElementsMcpToolHandler` but with an additional
 * filter need to only count ArchiMate concepts. Also the root isn't counted and it was renamed
 * from `count-elements` to `count-by-type` to better reflect its symmetry with the
 * bigArchiMate custom `count-by-layer` tool.
 *
 * Counts concepts in the diagram, grouped by type. Cheap alternative to dumping the full
 * `diagram-model` resource when the agent only needs to know "how big is this" or "do any"
 * concepts of type X exist".
 */
@injectable()
export class ArchiMateCountByTypeMcpToolHandler extends AbstractMcpDiagramToolHandler<CountElementsInput, ArchiMateCountByTypeOutput> {
   @inject(McpIdAliasService)
   protected override readonly aliasService: ArchiMateMcpIdAliasService;

   static readonly NAME = 'count-by-type';
   readonly name = ArchiMateCountByTypeMcpToolHandler.NAME;
   override readonly title: string = 'Count Concepts by Type';
   readonly description =
      'Count the concepts in the session diagram, grouped by concept type. ' +
      'Cheap sizing primitive — useful before deciding whether to load the full model with `diagram-model` ' +
      '(expensive on large diagrams) or whether a filtered `query-elements` call would suffice. ' +
      'Returns total count plus a per-type breakdown.';
   readonly inputSchema = CountElementsInputSchema;
   override readonly outputSchema = ArchiMateCountByTypeOutputSchema;

   protected override async createResult(_params: CountElementsInput): Promise<McpToolResult> {
      const countsByType: Record<string, number> = {};
      let total = 0;
      for (const id of this.modelState.index.allIds()) {
         const element = this.modelState.index.get(id);
         const isArchiMateConcept = ARCHIMATE_CONCEPT_TYPE_MAP.getReverse(element.type);
         if (!isArchiMateConcept) {
            continue;
         }
         countsByType[this.aliasService.aliasElementType(element.type)] =
            (countsByType[this.aliasService.aliasElementType(element.type)] ?? 0) + 1;
         total += 1;
      }
      return this.success(this.renderMarkdown(total, countsByType), { total, countsByType });
   }

   protected renderMarkdown(total: number, countsByType: Record<string, number>): string {
      const header = `Total concepts: ${total}`;
      const entries = Object.entries(countsByType);

      if (total === 0 || entries.length === 0) {
         return header;
      }

      const rows = entries
         .sort(([typeA, countA], [typeB, countB]) => countB - countA || typeA.localeCompare(typeB))
         .map(([type, count]) => `- ${this.aliasService.aliasElementType(type)}: ${count}`)
         .join('\n');

      return `${header}\n\nBy type:\n${rows}`;
   }
}
