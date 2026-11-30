import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import MUIDataTable, {
  MUIDataTableColumn,
  MUIDataTableIsRowCheck,
  MUIDataTableOptions,
} from 'mui-datatables';
import { db } from '../../models/db/dexieDb';
import { CaseManagementRecord } from '../../models/schemas/CaseManagement';
import CaseManagementFormDialog from '../dialogs/CaseManagementFormDialog';
import { processNotification } from '../../utilities/loaders';

export default function CaseManagementDataTable() {
  const [rows, setRows] = useState<CaseManagementRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setIsLoading(true);
      setRows(await db.caseManagement.toArray() as CaseManagementRecord[]);
      setIsLoading(false);
    })();
  }, []);

  const columns: MUIDataTableColumn[] = [
    { label: 'Case Name', name: 'name' },
    { label: 'Case Number', name: 'caseNumber' },
    { label: 'Case Worker', name: 'caseWorkerName' },
    { label: 'Status', name: 'status' },
    { label: 'Priority', name: 'priority' },
    {
      label: 'Tags',
      name: 'tags',
      options: {
        filter: true,
        customBodyRenderLite: (dataIndex: number) =>
          <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
            {(rows[dataIndex].tags ?? []).map((tag) => (
              <Chip key={tag} label={tag} size="small" />
            ))}
          </Box>,
      },
    },
    {
      label: 'Edit',
      name: 'Edit',
      options: {
        filter: false,
        sort: false,
        customBodyRenderLite: (dataIndex: number) =>
          <CaseManagementFormDialog
            mode="Edit"
            record={rows[dataIndex]}
            setRows={setRows}
          />,
      },
    },
  ];

  const options: MUIDataTableOptions = {
    searchAlwaysOpen: true,
    onRowsDelete: async (rowsDeleted: {
      lookup: Record<number, boolean>;
      data: MUIDataTableIsRowCheck[];
    }) => {
      const ids = Object.keys(rowsDeleted.lookup)
        .map((index) => rows[Number(index)]?.id)
        .filter((id): id is string => Boolean(id));

      try {
        await db.transaction(
          'rw',
          db.caseManagement,
          db.rapport,
          async () => {
            await db.rapport
              .where('caseManagementUuid')
              .anyOf(ids)
              .modify({ caseManagementUuid: null });
            await db.caseManagement.bulkDelete(ids);
          }
        );
        const nextRows = await db.caseManagement.toArray();
        setRows(nextRows as CaseManagementRecord[]);
        processNotification({
          title: 'Case(s) Deleted',
          message: 'The selected cases were deleted.',
          type: 'success',
        });
      } catch (deleteError) {
        processNotification({
          title: 'Case Delete Failed',
          message: String(deleteError),
          type: 'danger',
        });
      }
    },
    customToolbar: () =>
      <CaseManagementFormDialog
        mode="Add"
        record={new CaseManagementRecord()}
        setRows={setRows}
      />,
    setTableProps: () => ({ size: 'small' }),
    print: false,
    filter: true,
    download: false,
  };

  if (isLoading) return <div />;

  return (
    <Box sx={{ height: '100%', width: '100%' }}>
      <MUIDataTable
        title="Case Management"
        data={rows}
        columns={columns}
        options={options}
      />
    </Box>
  );
}
