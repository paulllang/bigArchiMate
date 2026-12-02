import { GlspElkLayoutEngine } from '@eclipse-glsp/layout-elk';
import { GGraph, GNode, GShapeElement, ModelState } from '@eclipse-glsp/server';
import { ElkNode, ElkShape } from 'elkjs';
import { inject, injectable } from 'inversify';
import { ElementNode, isElementNode } from '../../../language-server/generated/ast.js';
import { isGroupingNode } from '../../../language-server/util/ast-util.js';
import { ArchiMateModelState } from '../../common/model-state.js';

/**
 * Custom ELK layout engine for ArchiMate diagrams.
 *
 * Because the ArchiMate GModel keeps grouping children flat at the root level, this engine
 * temporarily reconstructs the Grouping hierarchy in the ELK graph so ELK can lay out each
 * grouping as a compound node, resize it around its children, and prevent unrelated
 * elements from overlapping it.
 */
@injectable()
export class ArchiMateElkLayoutEngine extends GlspElkLayoutEngine {
   @inject(ModelState)
   protected declare modelState: ArchiMateModelState;

   /**
    * Transforms the flat GLSP `GGraph` into a hierarchical `ElkNode` graph.
    * Moves each non-empty Grouping's children into the Grouping's `ElkNode`
    * before `elkjs` computes coordinates, leaving the underlying flat `GGraph` untouched.
    */
   protected override transformGraph(sgraph: GGraph): ElkNode {
      const elkGraph = super.transformGraph(sgraph) as ElkNode;
      const diagram = this.modelState.diagram;
      if (!diagram || !elkGraph.children?.length) {
         return elkGraph;
      }

      // Only non-empty groupings need compound restructuring; empty groupings stay regular leaf nodes
      const groupings = diagram.nodes.filter(
         (node): node is ElementNode => isElementNode(node) && isGroupingNode(node) && node.children.length > 0
      );
      if (groupings.length === 0) {
         return elkGraph;
      }

      const elkNodeById = new Map<string, ElkNode>(elkGraph.children.map(node => [node.id, node]));
      const childIdToGroupingId = new Map<string, string>();

      // 1. Move each grouping's child ElkNodes into the grouping's ElkNode
      for (const grouping of groupings) {
         const groupingId = this.modelState.index.findId(grouping);
         if (!groupingId) {
            continue;
         }
         const elkGrouping = elkNodeById.get(groupingId);
         if (!elkGrouping) {
            continue;
         }

         const childElkNodes: ElkNode[] = [];
         for (const child of grouping.children) {
            const childId = this.modelState.index.findId(child);
            if (!childId) {
               continue;
            }
            const elkChild = elkNodeById.get(childId);
            if (elkChild) {
               childElkNodes.push(elkChild);
               childIdToGroupingId.set(childId, groupingId);
            }
         }
         if (childElkNodes.length === 0) {
            continue;
         }

         // Clear stale dimensions so ELK sizes the container tightly around its children + padding
         delete elkGrouping.width;
         delete elkGrouping.height;
         elkGrouping.children = childElkNodes;
         elkGrouping.edges = [];
      }

      // 2. Remove moved children from the top-level graph
      elkGraph.children = elkGraph.children.filter(node => !childIdToGroupingId.has(node.id));

      return elkGraph;
   }

   protected override transformShape(elkShape: ElkShape, shape: GShapeElement): void {
      super.transformShape(elkShape, shape);
      // Fallback when layout runs before client ComputedBoundsAction populates shape.size
      if (!elkShape.width || !elkShape.height) {
         const layoutOptions = (shape as GNode).layoutOptions as Record<string, unknown> | undefined;
         elkShape.width = elkShape.width || Number(layoutOptions?.['prefWidth']) || 100;
         elkShape.height = elkShape.height || Number(layoutOptions?.['prefHeight']) || 100;
      }
   }
}
