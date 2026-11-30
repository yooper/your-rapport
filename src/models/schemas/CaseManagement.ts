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
    await db.transaction('rw', db.caseManagement, db.rapport, async () => {
      await db.rapport
        .where('caseManagementUuid')
        .equals(id)
        .modify({ caseManagementUuid: null });
      await db.caseManagement.delete(id);
    });
  }
}
