import type { CaseManagement as CaseManagementData } from '../../types';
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
    this.id = values.id ?? crypto.randomUUID();
    this.name = values.name ?? '';
    this.note = values.note;
    this.caseWorkerName = values.caseWorkerName;
    this.caseNumber = values.caseNumber;
    this.createdBy = values.createdBy ?? 'local';
    this.createdOn = values.createdOn ?? new Date();
    this.updatedBy = values.updatedBy;
    this.updatedOn = values.updatedOn;
    this.profileName = values.profileName;
    this.profileImage = values.profileImage;
    this.tags = values.tags ?? [];
    this.status = values.status ?? 'open';
    this.priority = values.priority ?? 'medium';
    this.attributes = values.attributes;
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
