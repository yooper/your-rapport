import Dexie, { type EntityTable } from 'dexie';
import { ApiKey, Domain, SelectorType, Tag, Url } from '../../types';
import { Selector } from '../schemas/Selector';
import { Artifact } from '../schemas/Artifact';
import { DiscoveryPlugin } from '../schemas/DiscoveryPlugin';
import { Rapport } from '../schemas/Rapport';
import { ScheduledAutomation } from '../schemas/ScheduledAutomation';
import BulkAutomationUrl from '../schemas/BulkAutomationUrl';
import type { CaseManagement as CaseManagementData } from '../../types';

const db = new Dexie('YourRapport') as Dexie & {
  selector: EntityTable<Selector, 'name'>;
  selectorType: EntityTable<SelectorType, 'name'>;
  tag: EntityTable<Tag, 'name'>;
  domain: EntityTable<Domain, 'name'>;
  url: EntityTable<Url, 'name'>;
  artifact: EntityTable<Artifact, 'uuid'>;
  discoveryPlugin: EntityTable<DiscoveryPlugin, 'uuid'>
  apiKey: EntityTable<ApiKey, 'key'>
  rapport: EntityTable<Rapport, 'uuid'>
  scheduledAutomation: EntityTable<ScheduledAutomation, 'uuid'>
  bulkAutomation: EntityTable<BulkAutomationUrl, 'uuid'>
  caseManagement: EntityTable<CaseManagementData, 'id'>
};
db.version(1).stores({
  selector: '&name, selectorTypeName',
  tag: '&name',
  domain: '&name',
  url: '&name',
  selectorType: '&name'
});
db.version(2).stores({
  artifact: '&uuid, rapportUuid',
});
db.version(3).stores({
  apiKey: '&key',
  discoveryPlugin: 'uuid, &label, pluginType'
});
db.version(4).stores({
  rapport: '&uuid, updatedOn, domain, isImportant'
});
db.version(5).stores({
  scheduledAutomation: '&uuid'
});
db.version(6).stores({
  bulkAutomation: '&uuid'
});
db.version(7).stores({
  rapport: '&uuid, updatedOn, domain, isImportant, caseManagementUuid',
  caseManagement: '&id, name, status, updatedOn'
}).upgrade((transaction) =>
  transaction.table('rapport')
    .where('caseManagementUuid')
    .equals('30583002-f730-4383-bf28-fdd8aadcf387')
    .modify({ caseManagementUuid: null })
);

export { db };
