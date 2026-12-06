import type { IRapport } from '../../types';
import type { DiscoveryPlugin } from './DiscoveryPlugin';
import { discoveryPluginRunner } from '../../services/discovery_plugin_services';
import { debug } from '../../services/logger_services';

export interface JobQueueEntry {
  uuid: string;
  discoveryPlugin: DiscoveryPlugin;
  rapport: IRapport;
  selectorValue: string | number | null;
  status: 'queued' | 'in progress' | 'error' | 'completed';
  details: string | null;
  createdOn: number;
  startedOn: number | null;
  completedOn: number | null;
}

export interface JobQueueSnapshotEntry {
  uuid: string;
  pluginType: string;
  pluginLabel: string;
  rapportUrl: string;
  status: JobQueueEntry['status'];
  details: string | null;
  createdOn: number;
  startedOn: number | null;
  completedOn: number | null;
}

export class JobQueue {
  private static queue: JobQueueEntry[] = [];
  private static history: JobQueueEntry[] = [];
  private isProcessing: boolean = false;
  private readonly concurrencyLimit: number;
  private activeJobs: JobQueueEntry[] = [];

  constructor(concurrencyLimit: number = 1) {
    this.concurrencyLimit = concurrencyLimit;
  }

  /**
   * Adds a job to the queue.
   * @param job The asynchronous function to be executed.
   */
  enqueue(
    job: Pick<JobQueueEntry, 'discoveryPlugin' | 'rapport'> &
      Partial<Pick<JobQueueEntry, 'selectorValue'>>
  ): void {
    JobQueue.queue.push({
      uuid: crypto.randomUUID(),
      discoveryPlugin: job.discoveryPlugin,
      rapport: job.rapport,
      selectorValue: job.selectorValue ?? null,
      status: 'queued',
      details: null,
      createdOn: Date.now(),
      startedOn: null,
      completedOn: null,
    });
    void this.processQueue();
  }

  getSnapshot(): {
    queued: JobQueueSnapshotEntry[];
    active: JobQueueSnapshotEntry[];
    recent: JobQueueSnapshotEntry[];
  } {
    const summarize = (job: JobQueueEntry): JobQueueSnapshotEntry => ({
      uuid: job.uuid,
      pluginType: job.discoveryPlugin.pluginType,
      pluginLabel: job.discoveryPlugin.label ?? 'Unnamed plugin',
      rapportUrl: job.rapport.url,
      status: job.status,
      details: job.details,
      createdOn: job.createdOn,
      startedOn: job.startedOn,
      completedOn: job.completedOn,
    });

    return {
      queued: JobQueue.queue.map(summarize),
      active: this.activeJobs.map(summarize),
      recent: JobQueue.history.map(summarize),
    };
  }

  /**
   * Processes jobs from the queue, respecting the concurrency limit.
   */
  private async processQueue(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;
    while (
      JobQueue.queue.length > 0 &&
      this.activeJobs.length < this.concurrencyLimit
    ) {
      const job = JobQueue.queue.shift(); // Get the next job
      if (!job) continue;

      this.activeJobs.push(job);
      job.status = 'in progress';
      job.startedOn = Date.now();
      try {
        await discoveryPluginRunner(
          job.discoveryPlugin,
          job.rapport,
          job.selectorValue
        );
        job.status = 'completed';
        job.details = 'Completed successfully';
      } catch (error) {
        job.status = 'error';
        job.details = error instanceof Error ? error.message : String(error);
        void debug('Job failed:', error);
      } finally {
        job.completedOn = Date.now();
        this.activeJobs = this.activeJobs.filter(
          (activeJob) => activeJob.uuid !== job.uuid
        );
        JobQueue.history.unshift(job);
        JobQueue.history.splice(20);
      }
    }
    this.isProcessing = false;
  }
}

