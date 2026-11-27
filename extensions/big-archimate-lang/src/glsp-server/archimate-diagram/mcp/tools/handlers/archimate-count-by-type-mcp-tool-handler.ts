import { ARCHIMATE_CONCEPT_TYPE_MAP } from '@big-archimate/protocol';
import { AbstractMcpDiagramToolHandler, CountElementsInput, CountElementsInputSchema, McpToolResult } from '@eclipse-glsp/server-mcp';
import { injectable } from 'inversify';
import * as z from 'zod/v4';

const ArchiMateCountByTypeOutputSchema = z.object({
   total: z.number().describe('Total element count across the diagram.'),
   countsByType: z.record(z.string(), z.number().int()).describe('Element count grouped by element type.')
});
export type ArchiMateCountByTypeOutput = z.infer<typeof ArchiMateCountByTypeOutputSchema>;

/**
 * This is basically a copy of the generic `CountElementsMcpToolHandler` but with an additional
 * filter need to only count ArchiMate elements. Also the root isn't counted an it was renamed
 * from `count-elements` to `count-by-type` to better refelct its symmetry with the
 * bigArchiMate custom `count-by-layer` tool.
 *
 * Counts elements in the diagram, grouped by type. Cheap alternative to dumping the full
 * `diagram-model` resource when the agent only needs to know "how big is this" or "do any
 * elements of type X exist".
 */
@injectable()
export class ArchiMateCountByTypeMcpToolHandler extends AbstractMcpDiagramToolHandler<CountElementsInput, ArchiMateCountByTypeOutput> {
   static readonly NAME = 'count-by-type';
   readonly name = ArchiMateCountByTypeMcpToolHandler.NAME;
   override readonly title: string = 'Count Elements by Type';
   readonly description =
      'Count the elements in the session diagram, grouped by element type. ' +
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
         countsByType[element.type] = (countsByType[element.type] ?? 0) + 1;
         total += 1;
      }
      return this.success(this.renderMarkdown(total, countsByType), { total, countsByType });
   }

   protected renderMarkdown(total: number, countsByType: Record<string, number>): string {
      const sorted = Object.entries(countsByType).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const rows = sorted.map(([type, count]) => `- ${type}: ${count}`).join('\n');
      return `Total elements: ${total}\n\nBy type:\n${rows}`;
   }
}
