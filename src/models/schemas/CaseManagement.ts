import type { CaseManagement as CaseManagementData } from '../../types';
import { DEFAULT_CASE_MANAGEMENT_UUID } from '../../services/constants';
import { db } from '../db/dexieDb';

export class CaseManagementRecord implements CaseManagementData {
  id: string;
  name: string;
  note?: string;
  caseWorkerName?: string;
  caseNumber?: string;
  createdBy: string;
  createdOn: Date;
  updatedBy?: string;
  updatedOn?: Date;
  profileName?: string;
  profileImage?: string;
  tags: string[];
  status: 'open' | 'closed';
  priority: 'low' | 'medium' | 'high';
  attributes?: Record<string, any>;

  constructor(values: Partial<CaseManagementData> = {}) {
    this.id = values.id ?? DEFAULT_CASE_MANAGEMENT_UUID;
    this.name = values.name ?? 'Default';
    this.note = values.note ?? 'Default case for saved captures';
    this.caseWorkerName = values.caseWorkerName;
    this.caseNumber = values.caseNumber ?? 'DEFAULT-001';
    this.createdBy = values.createdBy ?? 'local';
    this.createdOn = values.createdOn ?? new Date();
    this.updatedBy = values.updatedBy ?? 'local';
    this.updatedOn = values.updatedOn ?? this.createdOn;
    this.profileName = values.profileName;
    this.profileImage = values.profileImage;
    this.tags = values.tags ?? [];
    this.status = values.status ?? 'open';
    this.priority = values.priority ?? 'medium';
    this.attributes = values.attributes ?? {};
  }

  static async save(record: CaseManagementRecord): Promise<void> {
    await db.caseManagement.put({
      ...record,
      updatedBy: 'local',
      updatedOn: new Date(),
    });
  }

  static async delete(id: string): Promise<void> {
    await CaseManagementRecord.deleteMany([id]);
  }

  static async deleteMany(ids: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.includes(DEFAULT_CASE_MANAGEMENT_UUID)) {
      throw new Error('The default case cannot be deleted.');
    }
    if (uniqueIds.length === 0) return;

    await db.transaction('rw', db.caseManagement, db.rapport, async () => {
      const defaultCase = await db.caseManagement.get(DEFAULT_CASE_MANAGEMENT_UUID);
      if (!defaultCase) {
        throw new Error('The default case is missing from the database.');
      }
      await db.rapport
        .where('caseManagementUuid')
        .anyOf(uniqueIds)
        .modify({ caseManagementUuid: defaultCase.id });
      await db.caseManagement.bulkDelete(uniqueIds);
    });
  }
}
