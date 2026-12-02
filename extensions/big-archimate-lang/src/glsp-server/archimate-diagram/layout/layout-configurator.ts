import { ARCHIMATE_ELEMENT_TYPE_MAP, ARCHIMATE_JUNCTION_TYPE_MAP, getLayer } from '@big-archimate/protocol';
import { AbstractLayoutConfigurator } from '@eclipse-glsp/layout-elk';
import { GGraph, GNode, ModelState } from '@eclipse-glsp/server';
import { LayoutOptions } from 'elkjs';
import { inject, injectable } from 'inversify';
import { ElementNode, isElementNode } from '../../../language-server/generated/ast.js';
import { isGroupingNode } from '../../../language-server/util/ast-util.js';
import { ArchiMateModelState } from '../../common/model-state.js';

/**
 * Maps ArchiMate layer names to ELK partition indices.
 * Even numbers are used intentionally so odd indices (1, 3, 5, ...) act as
 * dedicated corridor rows between adjacent layers for cross-layer junctions and groupings.
 */
const LAYER_PARTITIONS: Record<string, number> = {
   Motivation: 0,
   Strategy: 2,
   Business: 4,
   Application: 6,
   Technology: 8,
   ImplementationAndMigration: 10
};

/**
 * Internal padding for non-empty Grouping containers in ELK format.
 * Reserves 40px at the top for the grouping header/title and 20px on the remaining sides.
 */
const GROUPING_PADDING = '[top=40,left=20,bottom=20,right=20]';

/**
 * Configures ELK layout options for ArchiMate diagrams.
 * Enforces top-to-bottom ArchiMate layer ordering via ELK partitioning, assigns
 * midpoint partitions to junctions, and applies nested layered layout to groupings.
 */
@injectable()
export class ArchiMateLayoutConfigurator extends AbstractLayoutConfigurator {
   @inject(ModelState)
   protected declare modelState: ArchiMateModelState;

   /**
    * Returns the ELK layout options for the root diagram graph.
    */
   protected override graphOptions(_graph: GGraph): LayoutOptions {
      return this.layeredOptions();
   }

   /**
    * Shared ELK Layered configuration applied to both the root diagram and the
    * interior of non-empty Grouping containers.
    */
   protected layeredOptions(): LayoutOptions {
      return {
         'elk.algorithm': 'layered',
         'elk.direction': 'DOWN',
         'elk.partitioning.activate': 'true',
         'elk.edgeRouting': 'ORTHOGONAL',
         'elk.separateConnectedComponents': 'false',
         'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',

         // Spacing
         'elk.spacing.nodeNode': '50', // Minimum horizontal gap between nodes
         'elk.layered.spacing.nodeNodeBetweenLayers': '75' // Minimum vertical gap between nodes
      };
   }

   /**
    * Returns node-specific ELK layout options:
    * - Groupings receive compound subgraph options, padding, and an outer partition.
    * - Junctions receive a partition based on their connected neighbors.
    *   This could be a partition between two layers if the junction connects elements from different layers.
    * - Standard ArchiMate elements receive the partition matching their ArchiMate layer.
    */
   protected override nodeOptions(node: GNode): LayoutOptions | undefined {
      const type = node.type as string;

      // 1. Grouping container: configure inner compound layout + outer partition
      const astNode = this.modelState.index.findElementNode(node.id);
      if (astNode && isGroupingNode(astNode)) {
         return this.groupingOptions(node, astNode);
      }

      // 2. Junction (partitioned calculated based on connected elements) or regular ArchiMate element (partitioned by layer)
      const partition = ARCHIMATE_JUNCTION_TYPE_MAP.getReverse(type) ? this.getConnectedPartition(node) : this.getElementPartition(node);
      if (partition === undefined) {
         return undefined;
      }

      return { 'elk.partitioning.partition': String(partition) };
   }

   /**
    * Computes ELK layout options for a Grouping node.
    * Empty groupings stay leaf nodes so their existing dimensions are preserved, while
    * non-empty groupings are configured as nested layered subgraphs with header padding.
    */
   protected groupingOptions(gNode: GNode, grouping: ElementNode): LayoutOptions | undefined {
      if (grouping.children.length === 0) {
         // An empty grouping in ArchiMate can still be connected via explicit composition edges
         const partition = this.getConnectedPartition(gNode);
         return partition !== undefined ? { 'elk.partitioning.partition': String(partition) } : undefined;
      }

      // Prefer the midpoint of contained children's layers; fall back to connected neighbors if the
      // grouping only contains layerless elements (e.g., junctions or locations)
      const partition = this.getGroupingChildrenPartition(grouping) ?? this.getConnectedPartition(gNode);
      return {
         // Reuse the layered options so children inside the grouping are laid out like the main diagram.
         ...this.layeredOptions(),
         'elk.padding': GROUPING_PADDING,
         ...(partition !== undefined && { 'elk.partitioning.partition': String(partition) })
      };
   }

   /**
    * Calculates the outer partition index for a Grouping as the midpoint between the
    * highest and lowest ArchiMate layers of its contained element children.
    */
   protected getGroupingChildrenPartition(grouping: ElementNode): number | undefined {
      const childPartitions: number[] = [];

      // Skip non-element children (e.g., junctions), which have no intrinsic ArchiMate layer
      for (const child of grouping.children) {
         if (!isElementNode(child)) {
            continue;
         }
         const gChild = this.modelState.index.findByClass(this.modelState.index.createId(child), GNode);
         const part = gChild ? this.getElementPartition(gChild) : undefined;
         if (part !== undefined) {
            childPartitions.push(part);
         }
      }

      if (childPartitions.length === 0) {
         return undefined;
      }
      // Midpoint places single-layer groupings in that layer and multi-layer groupings between their extremes
      return Math.round((Math.min(...childPartitions) + Math.max(...childPartitions)) / 2);
   }

   /**
    * Resolves a regular ArchiMate element GNode to its numeric layer partition.
    * Returns `undefined` for unknown types or concepts outside `LAYER_PARTITIONS`.
    */
   protected getElementPartition(element: GNode): number | undefined {
      const type = element.type as string;
      const concept = ARCHIMATE_ELEMENT_TYPE_MAP.getReverse(type);
      if (!concept) {
         return undefined;
      }
      const layerType = getLayer(concept);
      return LAYER_PARTITIONS[layerType];
   }

   /**
    * Computes a midpoint partition from all nodes directly connected to `node` via
    * incoming or outgoing edges. Used to position junctions and empty groupings
    * vertically between the ArchiMate layers they connect.
    */
   protected getConnectedPartition(node: GNode): number | undefined {
      const neighborIds = [
         ...this.modelState.index.getIncomingEdges(node).map(edge => edge.sourceId),
         ...this.modelState.index.getOutgoingEdges(node).map(edge => edge.targetId)
      ];

      const neighborPartitions: number[] = [];
      for (const neighborId of neighborIds) {
         const neighbor = this.modelState.index.findByClass(neighborId, GNode);
         if (!neighbor) {
            continue;
         }
         const neighborAst = this.modelState.index.findElementNode(neighborId);
         // For grouping neighbors, inspect only their children's layers (non-recursive) to avoid
         // mutual recursion cycles between connected groupings and junctions
         const part =
            neighborAst && isGroupingNode(neighborAst)
               ? this.getGroupingChildrenPartition(neighborAst)
               : this.getElementPartition(neighbor);
         if (part !== undefined) {
            neighborPartitions.push(part);
         }
      }

      if (neighborPartitions.length === 0) {
         return undefined;
      }
      // Place the node centrally between the topmost and bottommost connected partitions
      return Math.round((Math.min(...neighborPartitions) + Math.max(...neighborPartitions)) / 2);
   }
}
