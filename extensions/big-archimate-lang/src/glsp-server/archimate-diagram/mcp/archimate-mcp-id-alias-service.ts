import { DefaultMcpIdAliasService } from '@eclipse-glsp/server-mcp';
import { injectable } from 'inversify';

const REAL_TO_ALIAS_MAP: Record<string, string> = {
   // Application layer nodes
   'node:application-collaboration': 'Application_Collaboration',
   'node:application-component': 'Application_Component',
   'node:application-event': 'Application_Event',
   'node:application-function': 'Application_Function',
   'node:application-interaction': 'Application_Interaction',
   'node:application-interface': 'Application_Interface',
   'node:application-process': 'Application_Process',
   'node:application-service': 'Application_Service',
   'node:data-object': 'Application_DataObject',

   // Business layer nodes
   'node:business-actor': 'Business_Actor',
   'node:business-collaboration': 'Business_Collaboration',
   'node:business-event': 'Business_Event',
   'node:business-function': 'Business_Function',
   'node:business-interaction': 'Business_Interaction',
   'node:business-interface': 'Business_Interface',
   'node:business-object': 'Business_Object',
   'node:business-process': 'Business_Process',
   'node:business-role': 'Business_Role',
   'node:business-service': 'Business_Service',
   'node:contract': 'Business_Contract',
   'node:product': 'Business_Product',
   'node:representation': 'Business_Representation',

   // Technology layer nodes
   'node:artifact': 'Technology_Artifact',
   'node:communication-network': 'Technology_CommunicationNetwork',
   'node:device': 'Technology_Device',
   'node:distribution-network': 'Technology_DistributionNetwork',
   'node:equipment': 'Technology_Equipment',
   'node:facility': 'Technology_Facility',
   'node:material': 'Technology_Material',
   'node:node': 'Technology_Node',
   'node:path': 'Technology_Path',
   'node:system-software': 'Technology_SystemSoftware',
   'node:technology-collaboration': 'Technology_Collaboration',
   'node:technology-event': 'Technology_Event',
   'node:technology-function': 'Technology_Function',
   'node:technology-interaction': 'Technology_Interaction',
   'node:technology-interface': 'Technology_Interface',
   'node:technology-process': 'Technology_Process',
   'node:technology-service': 'Technology_Service',

   // Motivation layer nodes
   'node:assessment': 'Motivation_Assessment',
   'node:constraint': 'Motivation_Constraint',
   'node:driver': 'Motivation_Driver',
   'node:goal': 'Motivation_Goal',
   'node:meaning': 'Motivation_Meaning',
   'node:outcome': 'Motivation_Outcome',
   'node:principle': 'Motivation_Principle',
   'node:requirement': 'Motivation_Requirement',
   'node:stakeholder': 'Motivation_Stakeholder',
   'node:value': 'Motivation_Value',

   // Strategy layer nodes
   'node:capability': 'Strategy_Capability',
   'node:course-of-action': 'Strategy_CourseOfAction',
   'node:resource': 'Strategy_Resource',
   'node:value-stream': 'Strategy_ValueStream',

   // Implementation and Migration layer nodes
   'node:deliverable': 'ImplementationAndMigration_Deliverable',
   'node:gap': 'ImplementationAndMigration_Gap',
   'node:implementation-event': 'ImplementationAndMigration_Event',
   'node:plateau': 'ImplementationAndMigration_Plateau',
   'node:work-package': 'ImplementationAndMigration_WorkPackage',

   // Other layer nodes & junctions
   'node:grouping': 'Other_Grouping',
   'node:location': 'Other_Location',
   'node:circle:and': 'Junction_And',
   'node:circle:or': 'Junction_Or',

   // Edge types
   'edge:access': 'Rel_Access',
   'edge:aggregation': 'Rel_Aggregation',
   'edge:assignment': 'Rel_Assignment',
   'edge:association': 'Rel_Association',
   'edge:composition': 'Rel_Composition',
   'edge:flow': 'Rel_Flow',
   'edge:influence': 'Rel_Influence',
   'edge:realization': 'Rel_Realization',
   'edge:serving': 'Rel_Serving',
   'edge:specialization': 'Rel_Specialization',
   'edge:triggering': 'Rel_Triggering'
};

const ALIAS_TO_REAL_MAP: Record<string, string> = Object.fromEntries(
   Object.entries(REAL_TO_ALIAS_MAP).map(([realTypeId, aliasTypeId]) => [aliasTypeId, realTypeId])
);

/**
 * ArchiMate-specific extension of {@link DefaultMcpIdAliasService} that preserves session
 * element-ID aliasing while translating between internal GLSP element type IDs
 * (e.g. `node:business-process`, `edge:aggregation`) and to PlantUML concept type IDs
 * (e.g. `Business_Process`, `Rel_Aggregation`).
 */
@injectable()
export class ArchiMateMcpIdAliasService extends DefaultMcpIdAliasService {
   /**
    * Converts a real GLSP element type ID to its alias PlantUML concept typeID, falling back to the input
    * verbatim when no mapping exists.
    */
   aliasElementType(realElementTypeId: string): string {
      return REAL_TO_ALIAS_MAP[realElementTypeId] ?? realElementTypeId;
   }

   /**
    * Resolves an alias or real GLSP element type ID back to its real GLSP element type ID, falling
    * back to the input verbatim when no mapping exists.
    */
   lookupElementType(aliasOrRealElementTypeId: string): string {
      return ALIAS_TO_REAL_MAP[aliasOrRealElementTypeId] ?? aliasOrRealElementTypeId;
   }
}
