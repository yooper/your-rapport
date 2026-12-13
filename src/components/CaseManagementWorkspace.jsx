import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import LinkOffIcon from '@mui/icons-material/LinkOff';
import { db } from '../models/db/dexieDb';
import { CaseManagementRecord } from '../models/schemas/CaseManagement';
import { Rapport } from '../models/schemas/Rapport';
import { getUtcNow } from '../utilities/transformers';
import { DEFAULT_CASE_MANAGEMENT_UUID } from '../services/constants';

const emptyForm = {
  name: '',
  caseNumber: '',
  caseWorkerName: '',
  note: '',
  tags: [],
  status: 'open',
  priority: 'medium',
};

function CaseManagementWorkspace() {
  const [cases, setCases] = useState([]);
  const [rapports, setRapports] = useState([]);
  const [knownTags, setKnownTags] = useState([]);
  const [selectedTagFilters, setSelectedTagFilters] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingCase, setEditingCase] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  const availableCaseTags = useMemo(
    () =>
      Array.from(
        new Set([
          ...knownTags,
          ...cases.flatMap((record) => record.tags ?? []),
        ])
      ),
    [cases, knownTags]
  );
  const filteredCases = useMemo(
    () =>
      selectedTagFilters.length === 0
        ? cases
        : cases.filter((record) =>
            selectedTagFilters.some((tag) => record.tags?.includes(tag))
          ),
    [cases, selectedTagFilters]
  );
  const selectedCase = filteredCases.find((record) => record.id === selectedCaseId) ?? null;
  const assignedRapports = useMemo(
    () => rapports.filter((rapport) => rapport.caseManagementUuid === selectedCaseId),
    [rapports, selectedCaseId]
  );
  const unassignedRapports = useMemo(
    () => rapports.filter((rapport) => !rapport.caseManagementUuid),
    [rapports]
  );

  const refreshData = async () => {
    setIsLoading(true);
    try {
      const [nextCases, nextRapports, nextTags] = await Promise.all([
        db.caseManagement.orderBy('updatedOn').reverse().toArray(),
        db.rapport.orderBy('updatedOn').reverse().toArray(),
        db.tag.toArray(),
      ]);
      setCases(nextCases);
      setRapports(nextRapports);
      setKnownTags(nextTags.map((tag) => tag.name));
      setSelectedCaseId((currentId) => {
        if (nextCases.some((record) => record.id === currentId)) return currentId;
        return nextCases[0]?.id ?? null;
      });
      setError('');
    } catch (loadError) {
      setError(`Unable to load cases: ${String(loadError)}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  const openNewCase = () => {
    setEditingCase(null);
    setForm(emptyForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEditCase = () => {
    if (!selectedCase) return;
    setEditingCase(selectedCase);
    setForm({
      name: selectedCase.name ?? '',
      caseNumber: selectedCase.caseNumber ?? '',
      caseWorkerName: selectedCase.caseWorkerName ?? '',
      note: selectedCase.note ?? '',
      tags: selectedCase.tags ?? [],
      status: selectedCase.status ?? 'open',
      priority: selectedCase.priority ?? 'medium',
    });
    setFormError('');
    setFormOpen(true);
  };

  const saveCase = async () => {
    const name = form.name.trim();
    if (!name) {
      setFormError('Enter a case name before saving.');
      return;
    }

    try {
      const record = new CaseManagementRecord({
        ...editingCase,
        ...form,
        name,
        caseNumber: form.caseNumber.trim() || undefined,
        caseWorkerName: form.caseWorkerName.trim() || undefined,
        note: form.note.trim() || undefined,
        tags: Array.from(
          new Set(form.tags.map((tag) => tag.trim()).filter(Boolean))
        ),
      });
      await CaseManagementRecord.save(record);
      setSelectedTagFilters([]);
      setSelectedCaseId(record.id);
      setFormOpen(false);
      setFormError('');
      await refreshData();
    } catch (saveError) {
      setFormError(`Unable to save the case: ${String(saveError)}`);
    }
  };

  const handleTagFilterChange = (_event, tags) => {
    setSelectedTagFilters(tags);
    const matchingCases =
      tags.length === 0
        ? cases
        : cases.filter((record) =>
            tags.some((tag) => record.tags?.includes(tag))
          );
    if (!matchingCases.some((record) => record.id === selectedCaseId)) {
      setSelectedCaseId(matchingCases[0]?.id ?? null);
    }
  };

  const deleteCase = async () => {
    if (!selectedCase) return;
    try {
      await CaseManagementRecord.delete(selectedCase.id);
      setDeleteOpen(false);
      await refreshData();
    } catch (deleteError) {
      setDeleteOpen(false);
      setError(`Unable to delete the case: ${String(deleteError)}`);
    }
  };

  const assignRapport = async (rapport) => {
    if (!rapport || !selectedCase) return;
    try {
      await Rapport.put({
        ...rapport,
        caseManagementUuid: selectedCase.id,
        updatedOn: getUtcNow(),
      });
      await refreshData();
    } catch (assignError) {
      setError(`Unable to add the capture to this case: ${String(assignError)}`);
    }
  };

  const moveRapportToDefault = async (rapport) => {
    try {
      await Rapport.put({
        ...rapport,
        caseManagementUuid: DEFAULT_CASE_MANAGEMENT_UUID,
        updatedOn: getUtcNow(),
      });
      await refreshData();
    } catch (removeError) {
      setError(`Unable to remove the capture from this case: ${String(removeError)}`);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1400, mx: 'auto' }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        justifyContent="space-between"
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h4">Case management</Typography>
          <Typography color="text.secondary">
            Organize saved pages into cases and keep the evidence together.
          </Typography>
        </Box>
        <Button startIcon={<AddIcon />} variant="contained" onClick={openNewCase}>
          New case
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {isLoading ? (
        <Typography color="text.secondary">Loading cases...</Typography>
      ) : cases.length === 0 ? (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="h6">Start with your first case</Typography>
            <Typography color="text.secondary" sx={{ my: 1 }}>
              Create a case, then add captures from your collection to build an organized evidence file.
            </Typography>
            <Button startIcon={<AddIcon />} onClick={openNewCase}>Create a case</Button>
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={3}>
          <Grid item xs={12} md={4} lg={3}>
            <Stack spacing={1.5}>
              <Autocomplete
                multiple
                options={availableCaseTags}
                value={selectedTagFilters}
                onChange={handleTagFilterChange}
                renderInput={(params) => (
                  <TextField {...params} label="Filter cases by tag" />
                )}
              />
              {filteredCases.length === 0 ? (
                <Typography color="text.secondary">
                  No cases match the selected tags.
                </Typography>
              ) : filteredCases.map((record) => {
                const count = rapports.filter(
                  (rapport) => rapport.caseManagementUuid === record.id
                ).length;
                return (
                  <Card
                    key={record.id}
                    variant="outlined"
                    sx={{
                      borderColor: record.id === selectedCaseId ? 'primary.main' : undefined,
                    }}
                  >
                    <CardActionArea onClick={() => setSelectedCaseId(record.id)}>
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" spacing={1}>
                          <Typography variant="h6" noWrap>{record.name}</Typography>
                          <Chip
                            size="small"
                            label={record.status ?? 'open'}
                            color={record.status === 'closed' ? 'default' : 'success'}
                          />
                        </Stack>
                        {record.caseNumber && (
                          <Typography variant="body2" color="text.secondary">
                            {record.caseNumber}
                          </Typography>
                        )}
                        {record.tags?.length > 0 && (
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ mt: 1 }}>
                            {record.tags.map((tag) => (
                              <Chip key={tag} size="small" label={tag} />
                            ))}
                          </Stack>
                        )}
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                          {count} {count === 1 ? 'capture' : 'captures'} - {record.priority ?? 'medium'} priority
                        </Typography>
                      </CardContent>
                    </CardActionArea>
                  </Card>
                );
              })}
            </Stack>
          </Grid>

          <Grid item xs={12} md={8} lg={9}>
            {selectedCase && (
              <Card variant="outlined">
                <CardContent>
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ xs: 'stretch', sm: 'flex-start' }}
                    spacing={2}
                  >
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography variant="h5">{selectedCase.name}</Typography>
                        <Chip label={selectedCase.status ?? 'open'} size="small" />
                        <Chip label={`${selectedCase.priority ?? 'medium'} priority`} size="small" color="warning" />
                      </Stack>
                      {selectedCase.caseNumber && (
                        <Typography color="text.secondary" sx={{ mt: 1 }}>
                          Case number: {selectedCase.caseNumber}
                        </Typography>
                      )}
                      {selectedCase.caseWorkerName && (
                        <Typography color="text.secondary">
                          Case worker: {selectedCase.caseWorkerName}
                        </Typography>
                      )}
                      {selectedCase.tags?.length > 0 && (
                        <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ mt: 1 }}>
                          {selectedCase.tags.map((tag) => (
                            <Chip key={tag} size="small" label={tag} />
                          ))}
                        </Stack>
                      )}
                      <Typography variant="body2" color="text.secondary">
                        Created {new Date(selectedCase.createdOn).toLocaleDateString()}
                      </Typography>
                      {selectedCase.note && (
                        <Typography sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
                          {selectedCase.note}
                        </Typography>
                      )}
                    </Box>
                    <Stack direction="row" spacing={1}>
                      <IconButton aria-label="Edit case" onClick={openEditCase}>
                        <EditOutlinedIcon />
                      </IconButton>
                      {selectedCase.id !== DEFAULT_CASE_MANAGEMENT_UUID && (
                        <IconButton
                          aria-label="Delete case"
                          color="error"
                          onClick={() => setDeleteOpen(true)}
                        >
                          <DeleteOutlineIcon />
                        </IconButton>
                      )}
                    </Stack>
                  </Stack>

                  <Box sx={{ mt: 3 }}>
                    <Typography variant="h6" sx={{ mb: 1 }}>
                      Evidence ({assignedRapports.length})
                    </Typography>
                    <Autocomplete
                      options={unassignedRapports}
                      value={null}
                      getOptionLabel={(rapport) =>
                        `${rapport.title || rapport.url}${rapport.domain ? ` — ${rapport.domain}` : ''}`
                      }
                      isOptionEqualToValue={(option, value) => option.uuid === value.uuid}
                      onChange={(_event, rapport) => assignRapport(rapport)}
                      noOptionsText="No unassigned captures available"
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Add a saved capture"
                          placeholder="Search unassigned captures"
                        />
                      )}
                    />
                    {assignedRapports.length === 0 ? (
                      <Typography color="text.secondary" sx={{ mt: 2 }}>
                        No captures are assigned to this case yet.
                      </Typography>
                    ) : (
                      <Stack spacing={1} sx={{ mt: 2 }}>
                        {assignedRapports.map((rapport) => (
                          <Card key={rapport.uuid} variant="outlined">
                            <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="center"
                                spacing={2}
                              >
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography noWrap>
                                    {rapport.title || rapport.url || 'Untitled capture'}
                                  </Typography>
                                  <Typography
                                    component="a"
                                    href={rapport.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    variant="body2"
                                    color="text.secondary"
                                    sx={{ overflowWrap: 'anywhere' }}
                                  >
                                    {rapport.url}
                                  </Typography>
                                </Box>
                                {selectedCase.id !== DEFAULT_CASE_MANAGEMENT_UUID && (
                                  <IconButton
                                    aria-label="Move capture to Default case"
                                    title="Move to Default case"
                                    onClick={() => moveRapportToDefault(rapport)}
                                  >
                                    <LinkOffIcon />
                                  </IconButton>
                                )}
                              </Stack>
                            </CardContent>
                          </Card>
                        ))}
                      </Stack>
                    )}
                  </Box>
                </CardContent>
              </Card>
            )}
          </Grid>
        </Grid>
      )}

      <Dialog open={formOpen} onClose={() => setFormOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{editingCase ? 'Edit case' : 'Create case'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField
              autoFocus
              required
              label="Case name"
              value={form.name}
              onChange={(event) => {
                setForm({ ...form, name: event.target.value });
                setFormError('');
              }}
              inputProps={{ maxLength: 120 }}
            />
            <TextField
              label="Case number"
              value={form.caseNumber}
              onChange={(event) => setForm({ ...form, caseNumber: event.target.value })}
              inputProps={{ maxLength: 80 }}
            />
            <TextField
              label="Case worker"
              value={form.caseWorkerName}
              onChange={(event) => setForm({ ...form, caseWorkerName: event.target.value })}
              inputProps={{ maxLength: 120 }}
            />
            <Autocomplete
              multiple
              freeSolo
              options={availableCaseTags}
              value={form.tags}
              onChange={(_event, tags) => setForm({ ...form, tags })}
              renderInput={(params) => (
                <TextField {...params} label="Case tags" placeholder="Type a tag and press Enter" />
              )}
            />
            <TextField
              label="Description"
              multiline
              minRows={3}
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
              inputProps={{ maxLength: 2000 }}
            />
            <FormControl>
              <InputLabel id="case-status-label">Status</InputLabel>
              <Select
                labelId="case-status-label"
                label="Status"
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value })}
              >
                <MenuItem value="open">Open</MenuItem>
                <MenuItem value="closed">Closed</MenuItem>
              </Select>
            </FormControl>
            <FormControl>
              <InputLabel id="case-priority-label">Priority</InputLabel>
              <Select
                labelId="case-priority-label"
                label="Priority"
                value={form.priority}
                onChange={(event) => setForm({ ...form, priority: event.target.value })}
              >
                <MenuItem value="low">Low</MenuItem>
                <MenuItem value="medium">Medium</MenuItem>
                <MenuItem value="high">High</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFormOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={saveCase}>Save case</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)}>
        <DialogTitle>Delete this case?</DialogTitle>
        <DialogContent>
          <Typography>
            "{selectedCase?.name}" will be deleted. Its captures will be moved to the Default case.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteOpen(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={deleteCase}>
            Delete case
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default CaseManagementWorkspace;
