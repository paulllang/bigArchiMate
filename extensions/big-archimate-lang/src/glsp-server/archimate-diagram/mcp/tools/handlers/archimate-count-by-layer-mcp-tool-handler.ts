import { ARCHIMATE_NODE_TYPE_MAP, getLayer, isElementType, isJunctionType, layerTypes } from '@big-archimate/protocol';
import { AbstractMcpDiagramToolHandler, McpDiagramScopedInputSchema, McpToolResult } from '@eclipse-glsp/server-mcp';
import { injectable } from 'inversify';
import * as z from 'zod/v4';

const ArchiMateCountByLayerInputSchema = McpDiagramScopedInputSchema;
type ArchiMateCountByLayerInput = z.infer<typeof ArchiMateCountByLayerInputSchema>;

const ArchiMateCountByLayerOutputSchema = z.object({
   total: z.number().describe('Total number of elements and junctions in the diagram.'),
   countsByLayer: z
      .record(z.string(), z.number())
      .describe('Element and junction count per ArchiMate layer (Business, Application, Technology, ...).')
});
type ArchiMateCountByLayerOutput = z.infer<typeof ArchiMateCountByLayerOutputSchema>;

/**
 * Counts nodes (= ArchiMate elements and junctions) grouped by the standard ArchiMate layer (Business, Application,
 * Technology, Motivation, Strategy, ImplementationAndMigration, Other). Useful as a quick
 * "is this diagram balanced across layers" check before loading the full diagram-model.
 *
 * Relations and the graph itself are not included.
 */
@injectable()
export class ArchiMateCountByLayerMcpToolHandler extends AbstractMcpDiagramToolHandler<
   ArchiMateCountByLayerInput,
   ArchiMateCountByLayerOutput
> {
   static readonly NAME = 'count-by-layer';
   readonly name = ArchiMateCountByLayerMcpToolHandler.NAME;
   override readonly title = 'Count Elements and Junctions by ArchiMate Layer';
   readonly description =
      'Count elements and junctions in the diagram grouped by ArchiMate layers ' +
      '(Business, Application, Technology, Motivation, Strategy, ImplementationAndMigration, Other). ' +
      'Cheap layer-balance check before fetching the full `diagram-model`. ' +
      'Relations are excluded.';
   readonly inputSchema = ArchiMateCountByLayerInputSchema;
   override readonly outputSchema = ArchiMateCountByLayerOutputSchema;

   protected async createResult(_params: ArchiMateCountByLayerInput): Promise<McpToolResult> {
      const countsByLayer: Record<string, number> = Object.fromEntries(layerTypes.map(layer => [layer, 0]));
      let total = 0;
      for (const id of this.modelState.index.allIds()) {
         const element = this.modelState.index.get(id);
         if (!element) {
            continue;
         }
         const concept = ARCHIMATE_NODE_TYPE_MAP.getReverse(element.type);
         if (!concept || !(isElementType(concept) || isJunctionType(concept))) {
            continue;
         }
         const layer = getLayer(concept);
         countsByLayer[layer] = (countsByLayer[layer] ?? 0) + 1;
         total += 1;
      }
      return this.success(this.renderMarkdown(total, countsByLayer), { total, countsByLayer });
   }

   protected renderMarkdown(total: number, countsByLayer: Record<string, number>): string {
      const rows = layerTypes.map(layer => `- ${layer}: ${countsByLayer[layer] ?? 0}`).join('\n');
      return `Total elements and junctions: ${total}\n\nBy layer:\n${rows}`;
   }
}
