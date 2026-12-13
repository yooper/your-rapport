import React, { Fragment, useEffect, useState } from 'react';
import AddBoxIcon from '@mui/icons-material/AddBox';
import EditIcon from '@mui/icons-material/Edit';
import {
  Autocomplete,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormGroup,
  IconButton,
  MenuItem,
  Stack,
  TextField,
} from '@mui/material';
import { db } from '../../models/db/dexieDb';
import { CaseManagementRecord } from '../../models/schemas/CaseManagement';
import { processNotification } from '../../utilities/loaders';

type Mode = 'Add' | 'Edit';

interface Props {
  mode: Mode;
  record: CaseManagementRecord;
  setRows: (rows: CaseManagementRecord[]) => void;
}

export default function CaseManagementFormDialog({
  mode,
  record: initialRecord,
  setRows,
}: Props) {
  const [open, setOpen] = useState(false);
  const [record, setRecord] = useState(initialRecord);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => setRecord(initialRecord), [initialRecord]);

  useEffect(() => {
    if (open) {
      void db.tag.toArray().then((tags) =>
        setKnownTags(tags.map((tag) => tag.name))
      );
    }
  }, [open]);

  const handleClose = () => {
    setOpen(false);
    setError('');
  };

  const handleSave = async () => {
    const name = record.name.trim();
    if (!name) {
      setError('Enter a case name before saving.');
      return;
    }

    try {
      const savedRecord = new CaseManagementRecord({
        ...record,
        id: mode === 'Edit' ? record.id : crypto.randomUUID(),
        name,
        caseNumber: record.caseNumber?.trim() || undefined,
        caseWorkerName: record.caseWorkerName?.trim() || undefined,
        note: record.note?.trim() || undefined,
        tags: Array.from(new Set((record.tags ?? []).filter(Boolean))),
        createdOn: record.createdOn ?? new Date(),
      });

      await CaseManagementRecord.save(savedRecord);
      setRows((await db.caseManagement.toArray()) as CaseManagementRecord[]);
      processNotification({
        title: mode === 'Add' ? 'Case Added' : 'Case Updated',
        message: mode === 'Add'
          ? 'A new case was added.'
          : 'The case was updated.',
        type: 'success',
      });
      handleClose();
    } catch (saveError) {
      setError(`Unable to save the case: ${String(saveError)}`);
    }
  };

  return (
    <Fragment>
      <IconButton
        color="primary"
        aria-label={mode === 'Add' ? 'Add case' : 'Edit case'}
        onClick={() => setOpen(true)}
        size="large"
      >
        {mode === 'Add' ? <AddBoxIcon /> : <EditIcon />}
      </IconButton>

      <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
        <DialogTitle>{mode === 'Add' ? 'Add Case' : 'Edit Case'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <TextField error helperText={error} value="" disabled />}
            <TextField
              label="Case Name"
              value={record.name}
              onChange={(event) =>
                setRecord({ ...record, name: event.target.value })
              }
              required
              fullWidth
            />
            <TextField
              label="Case Number"
              value={record.caseNumber ?? ''}
              onChange={(event) =>
                setRecord({ ...record, caseNumber: event.target.value })
              }
              fullWidth
            />
            <TextField
              label="Case Worker"
              value={record.caseWorkerName ?? ''}
              onChange={(event) =>
                setRecord({ ...record, caseWorkerName: event.target.value })
              }
              fullWidth
            />
            <TextField
              select
              label="Status"
              value={record.status}
              onChange={(event) =>
                setRecord({
                  ...record,
                  status: event.target.value as 'open' | 'closed',
                })
              }
              fullWidth
            >
              <MenuItem value="open">Open</MenuItem>
              <MenuItem value="closed">Closed</MenuItem>
            </TextField>
            <TextField
              select
              label="Priority"
              value={record.priority}
              onChange={(event) =>
                setRecord({
                  ...record,
                  priority: event.target.value as 'low' | 'medium' | 'high',
                })
              }
              fullWidth
            >
              <MenuItem value="low">Low</MenuItem>
              <MenuItem value="medium">Medium</MenuItem>
              <MenuItem value="high">High</MenuItem>
            </TextField>
            <FormControl>
              <FormGroup>
                <Autocomplete
                  multiple
                  freeSolo
                  options={knownTags}
                  value={record.tags ?? []}
                  onChange={(_event, tags) =>
                    setRecord({ ...record, tags })
                  }
                  renderTags={(value, getTagProps) =>
                    value.map((option, index) => (
                      <Chip
                        {...getTagProps({ index })}
                        key={`${option}_${index}`}
                        label={option}
                        size="small"
                      />
                    ))
                  }
                  renderInput={(params) => (
                    <TextField {...params} label="Tags" />
                  )}
                />
              </FormGroup>
            </FormControl>
            <TextField
              label="Notes"
              value={record.note ?? ''}
              onChange={(event) =>
                setRecord({ ...record, note: event.target.value })
              }
              multiline
              minRows={3}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClose} variant="contained" color="cancel">
            Cancel
          </Button>
          <Button onClick={handleSave} variant="contained" color="primary">
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Fragment>
  );
}
