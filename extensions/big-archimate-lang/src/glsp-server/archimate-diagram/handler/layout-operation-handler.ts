import { Command, GNode, JsonOperationHandler, LayoutEngine, LayoutOperation, MaybePromise, ModelState } from '@eclipse-glsp/server';
import { inject, injectable } from 'inversify';
import { DiagramNode, isElementNode } from '../../../language-server/generated/ast.js';
import { ArchiMateCommand } from '../../common/command.js';
import { ArchiMateModelState } from '../../common/model-state.js';

/**
 * Handles GLSP `LayoutOperation` requests (e.g. from the auto-layout toolbar button).
 * Delegates coordinate calculation to the configured ELK `LayoutEngine` and writes the
 * resulting positions (and updated grouping dimensions) back into the semantic AST.
 */
@injectable()
export class ArchiMateLayoutOperationHandler extends JsonOperationHandler {
   readonly operationType = LayoutOperation.KIND;

   @inject(ModelState)
   protected declare modelState: ArchiMateModelState;

   @inject(LayoutEngine)
   protected readonly layoutEngine: LayoutEngine;

   override createCommand(operation: LayoutOperation): MaybePromise<Command | undefined> {
      return new ArchiMateCommand(this.modelState, () => this.layoutDiagram(operation));
   }

   /**
    * Runs ELK layout on the current GModel and persists the computed bounds
    * back to every node in the semantic diagram.
    */
   protected async layoutDiagram(operation: LayoutOperation): Promise<void> {
      await this.layoutEngine.layout(operation);

      for (const node of this.modelState.diagram.nodes) {
         this.applyNodeLayout(node);
      }
   }

   /**
    * Copies the calculated position (and recalculated container size for non-empty groupings)
    * from a `GNode` back to its corresponding AST node, then recurses into any children.
    */
   protected applyNodeLayout(node: DiagramNode): void {
      const id = this.modelState.index.findId(node);
      const gNode = id ? this.modelState.index.findByClass(id, GNode) : undefined;

      if (gNode?.position) {
         // Top-level nodes receive absolute coordinates; children of a compound grouping
         // already receive coordinates relative to their parent grouping from ELK
         node.x = Math.round(gNode.position.x);
         node.y = Math.round(gNode.position.y);
      }

      if (isElementNode(node) && node.children.length > 0) {
         // Only update dimensions for non-empty groupings whose container size ELK recalculated
         // around their children + padding; leaf nodes keep their existing sizes
         if (gNode?.size) {
            node.width = Math.round(gNode.size.width);
            node.height = Math.round(gNode.size.height);
         }

         for (const child of node.children) {
            this.applyNodeLayout(child);
         }
      }
   }
}
