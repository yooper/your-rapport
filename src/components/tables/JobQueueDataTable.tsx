import * as React from 'react';
import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import MUIDataTable from 'mui-datatables';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { db } from '../../models/db/dexieDb';
import { GET_JOB_QUEUE_SNAPSHOT } from '../../services/constants';
import type { JobQueueSnapshotEntry } from '../../models/schemas/JobQueue';

type JobQueueRow = {
  uuid: string;
  source: string;
  name: string;
  pluginType: string;
  status: string;
  url: string;
  createdOn: number;
  startedOn: number | null;
  completedOn: number | null;
  details: string;
};

interface JobQueueSnapshot {
  queued: JobQueueSnapshotEntry[];
  active: JobQueueSnapshotEntry[];
  recent: JobQueueSnapshotEntry[];
}

function formatTimestamp(value: number | null): string {
  return value == null ? '' : new Date(value).toLocaleString();
}

export default function JobQueueDataTable(): JSX.Element {
  const [rows, setRows] = useState<JobQueueRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    let refreshInProgress = false;

    const refresh = async (): Promise<void> => {
      if (refreshInProgress) return;
      refreshInProgress = true;
      try {
        const [bulkJobs, snapshot] = await Promise.all([
          db.bulkAutomation.toArray(),
          chrome.runtime.sendMessage({ cmd: GET_JOB_QUEUE_SNAPSHOT }) as Promise<JobQueueSnapshot>,
        ]);
        if (
          !snapshot ||
          !Array.isArray(snapshot.queued) ||
          !Array.isArray(snapshot.active) ||
          !Array.isArray(snapshot.recent)
        ) {
          throw new Error('The background job queue returned an invalid response.');
        }

        const bulkRows: JobQueueRow[] = bulkJobs.map((job) => ({
          uuid: `bulk-${job.uuid}`,
          source: job.scheduledAutomation ? 'Scheduled Automation' : 'Bulk Automation',
          name: job.description || job.url,
          pluginType: job.discoveryPlugin?.pluginType ?? '',
          status: job.status,
          url: job.url,
          createdOn: Number(job.createdOn) * 1000,
          startedOn: job.ranOn,
          completedOn: job.completedOn,
          details: job.failReason ?? job.description ?? '',
        }));
        const pluginRows: JobQueueRow[] = [
          ...snapshot.queued,
          ...snapshot.active,
          ...snapshot.recent,
        ].map((job) => ({
          uuid: `plugin-${job.uuid}`,
          source: 'Discovery Plugin',
          name: job.pluginLabel,
          pluginType: job.pluginType,
          status: job.status,
          url: job.rapportUrl,
          createdOn: job.createdOn,
          startedOn: job.startedOn,
          completedOn: job.completedOn,
          details: job.details ?? '',
        }));

        if (isMounted) {
          setRows(
            [...bulkRows, ...pluginRows].sort(
              (left, right) => right.createdOn - left.createdOn
            )
          );
          setError(null);
        }
      } catch (refreshError) {
        if (isMounted) {
          setError(
            refreshError instanceof Error
              ? refreshError.message
              : String(refreshError)
          );
        }
      } finally {
        refreshInProgress = false;
      }
    };

    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 2000);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const columns = [
    { name: 'source', label: 'QUEUE', options: { filter: true } },
    { name: 'name', label: 'JOB', options: { filter: true } },
    { name: 'pluginType', label: 'PLUGIN TYPE', options: { filter: true } },
    { name: 'status', label: 'STATUS', options: { filter: true } },
    {
      name: 'url',
      label: 'URL',
      options: {
        customBodyRender: (value: string) =>
          value ? (
            <Tooltip title={value}>
              <a href={value} target="_blank" rel="noreferrer">
                {value}
              </a>
            </Tooltip>
          ) : null,
      },
    },
    {
      name: 'createdOn',
      label: 'CREATED',
      options: { customBodyRender: formatTimestamp },
    },
    {
      name: 'startedOn',
      label: 'STARTED',
      options: { customBodyRender: formatTimestamp },
    },
    {
      name: 'completedOn',
      label: 'COMPLETED',
      options: { customBodyRender: formatTimestamp },
    },
    { name: 'details', label: 'DETAILS' },
  ];

  return (
    <Box sx={{ height: '100%', width: '100%' }}>
      <Typography variant="caption" color="text.secondary">
        Bulk and scheduled jobs are read from the persistent automation table.
        Discovery Plugin jobs show queued, active, and the 20 most recent runs
        from the background worker.
      </Typography>
      {error ? (
        <Alert severity="error" variant="outlined" sx={{ my: 1 }}>
          Unable to refresh the job queue: {error}
        </Alert>
      ) : null}
      <MUIDataTable
        title="Job Queue"
        data={rows}
        columns={columns}
        options={{
          searchAlwaysOpen: true,
          rowsPerPage: 25,
          rowsPerPageOptions: [10, 25, 50, 100],
          print: false,
          download: false,
        }}
      />
    </Box>
  );
}
