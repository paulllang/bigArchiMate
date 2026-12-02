import { BindingTarget, InstanceMultiBinding } from '@eclipse-glsp/server';
import {
   CountElementsMcpToolHandler,
   CreateEdgesMcpToolHandler,
   CreateNodesMcpToolHandler,
   DefaultMcpDiagramModule,
   DeleteElementsMcpToolHandler,
   DiagramModelMcpToolHandler,
   ElementTypesProvider,
   McpDiagramToolHandlerConstructor,
   McpLabelProvider,
   McpModelSerializer,
   ModifyEdgesMcpToolHandler,
   ModifyNodesMcpToolHandler,
   QueryElementsMcpToolHandler,
   ValidateDiagramMcpToolHandler
} from '@eclipse-glsp/server-mcp';
import { ArchiMateElementTypesProvider } from './archimate-element-types-provider.js';
import { ArchiMateMcpIdAliasService } from './archimate-mcp-id-alias-service.js';
import { ArchiMateMcpLabelProvider } from './archimate-mcp-label-provider.js';
import { ArchiMateMcpModelSerializer } from './archimate-mcp-model-serializer.js';
import { ArchiMateCountByLayerMcpToolHandler } from './tools/handlers/archimate-count-by-layer-mcp-tool-handler.js';
import { ArchiMateCountByTypeMcpToolHandler } from './tools/handlers/archimate-count-by-type-mcp-tool-handler.js';
import { ArchiMateCreateEdgesMcpToolHandler } from './tools/handlers/archimate-create-edges-mcp-tool-handler.js';
import { ArchiMateCreateNodesMcpToolHandler } from './tools/handlers/archimate-create-nodes-mcp-tool-handler.js';
import { ArchiMateDeleteElementsMcpToolHandler } from './tools/handlers/archimate-delete-elements-mcp-tool-handler.js';
import { ArchiMateModifyEdgesMcpToolHandler } from './tools/handlers/archimate-modify-edges-mcp-tool-handler.js';
import { ArchiMateModifyNodesMcpToolHandler } from './tools/handlers/archimate-modify-nodes-mcp-tool-handler.js';
import { ArchiMateValidateDiagramMcpToolHandler } from './tools/handlers/archimate-validate-diagram-mcp-tool-handler.js';
import { StructuredArchiMateModelMcpToolHandler } from './tools/handlers/structured-archimate-model-mcp-tool-handler.js';
import { StructuredArchiMateQueryElementsMcpToolHandler } from './tools/handlers/structured-archimate-query-elements-mcp-tool-handler.js';
import { UnstructuredArchiMateModelMcpToolHandler } from './tools/handlers/unstructured-archimate-model-mcp-tool-handler.js';
import { UnstructuredArchiMateQueryElementsMcpToolHandler } from './tools/handlers/unstructured-archimate-query-elements-mcp-tool-handler.js';

/**
 * ArchiMate-specific diagram-scope MCP module. Inherits the default MCP tool set
 * (session-info, query-elements, diagram-model, create-nodes, ...) and binds
 * ArchiMate-aware providers for element-type enumeration, label lookup, and
 * model serialization. Adds the archimate-layer-summary tool.
 */
export class ArchiMateMcpDiagramModule extends DefaultMcpDiagramModule {
   protected override bindElementTypesProvider(): BindingTarget<ElementTypesProvider> {
      return ArchiMateElementTypesProvider;
   }

   protected override bindIdAliasService(): BindingTarget<McpIdAliasService> {
      return ArchiMateMcpIdAliasService;
   }

   protected override bindLabelProvider(): BindingTarget<McpLabelProvider> {
      return ArchiMateMcpLabelProvider;
   }

   protected override bindModelSerializer(): BindingTarget<McpModelSerializer> {
      return ArchiMateMcpModelSerializer;
   }

   protected override configureToolHandlers(binding: InstanceMultiBinding<McpDiagramToolHandlerConstructor>): void {
      super.configureToolHandlers(binding);
      binding.add(ArchiMateCountByLayerMcpToolHandler);
      binding.rebind(CountElementsMcpToolHandler, ArchiMateCountByTypeMcpToolHandler);
      binding.rebind(CreateNodesMcpToolHandler, ArchiMateCreateNodesMcpToolHandler);
      binding.rebind(CreateEdgesMcpToolHandler, ArchiMateCreateEdgesMcpToolHandler);
      binding.rebind(DeleteElementsMcpToolHandler, ArchiMateDeleteElementsMcpToolHandler);
      binding.rebind(ModifyNodesMcpToolHandler, ArchiMateModifyNodesMcpToolHandler);
      binding.rebind(ValidateDiagramMcpToolHandler, ArchiMateValidateDiagramMcpToolHandler);
      binding.rebind(ModifyEdgesMcpToolHandler, ArchiMateModifyEdgesMcpToolHandler);

      /**
       * @experimental
       * This is a makeshift solution. If later evalutation shows both structured and unstructured approachs
       * have their reight to exist (e.g., one approach is more token efficient, but generates worse diagrams),
       * the user will be able to choose his/her preferred option in the app's settings.
       */
      const isStructured = false;

      if (isStructured) {
         binding.rebind(DiagramModelMcpToolHandler, StructuredArchiMateModelMcpToolHandler);
         binding.rebind(QueryElementsMcpToolHandler, StructuredArchiMateQueryElementsMcpToolHandler);
      } else {
         binding.rebind(DiagramModelMcpToolHandler, UnstructuredArchiMateModelMcpToolHandler);
         binding.rebind(QueryElementsMcpToolHandler, UnstructuredArchiMateQueryElementsMcpToolHandler);
      }
   }
}
