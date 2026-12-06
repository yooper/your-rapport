import Dexie, { type EntityTable } from 'dexie';
import { ApiKey, Domain, SelectorType, Tag, Url } from '../../types';
import { Selector } from '../schemas/Selector';
import { Artifact } from '../schemas/Artifact';
import { DiscoveryPlugin } from '../schemas/DiscoveryPlugin';
import { Rapport } from '../schemas/Rapport';
import { ScheduledAutomation } from '../schemas/ScheduledAutomation';
import { SocialComment } from '../schemas/SocialComment';
import BulkAutomationUrl from '../schemas/BulkAutomationUrl';
import type { CaseManagement as CaseManagementData } from '../../types';
import { DEFAULT_CASE_MANAGEMENT_UUID } from '../../services/constants';

const createDefaultCaseManagementRecord = (): CaseManagementData => {
  const now = new Date();
  return {
    id: DEFAULT_CASE_MANAGEMENT_UUID,
    name: 'Default',
    note: 'Default case for saved captures',
    caseNumber: 'DEFAULT-001',
    createdBy: 'local',
    createdOn: now,
    updatedBy: 'local',
    updatedOn: now,
    tags: [],
    status: 'open',
    priority: 'medium',
    attributes: {},
  };
};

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
  socialComment: EntityTable<SocialComment, 'uuid'>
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
}).upgrade(async (transaction) => {
  const caseManagementTable = transaction.table('caseManagement');
  if (!(await caseManagementTable.get(DEFAULT_CASE_MANAGEMENT_UUID))) {
    await caseManagementTable.put(createDefaultCaseManagementRecord());
  }
});
db.version(8).stores({
  socialComment: '&uuid, rapportUuid'
});
db.version(9).stores({
  rapport: '&uuid, updatedOn, domain, isImportant, caseManagementUuid',
  caseManagement: '&id, name, status, updatedOn',
}).upgrade(async (transaction) => {
  const caseManagementTable = transaction.table('caseManagement');
  if (!(await caseManagementTable.get(DEFAULT_CASE_MANAGEMENT_UUID))) {
    await caseManagementTable.put(createDefaultCaseManagementRecord());
  }

  const caseIds = new Set(
    (await caseManagementTable.toCollection().primaryKeys()).map(String)
  );
  await transaction.table('rapport').toCollection().modify((rapport) => {
    if (!rapport.caseManagementUuid || !caseIds.has(String(rapport.caseManagementUuid))) {
      rapport.caseManagementUuid = DEFAULT_CASE_MANAGEMENT_UUID;
    }
  });
});

db.on('ready', async () => {
  const defaultCase = await db.caseManagement.get(DEFAULT_CASE_MANAGEMENT_UUID);
  if (!defaultCase) {
    await db.caseManagement.put(createDefaultCaseManagementRecord());
  }
});

export { db };
