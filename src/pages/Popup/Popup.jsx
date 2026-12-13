import './Popup.css';
import Grid from '@mui/material/Unstable_Grid2';
import * as React from 'react';
import { useEffect, useState } from 'react';
import {
  getActiveTab,
  hideLoader,
  processNotification,
  showLoader,
} from '../../utilities/loaders';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import {
  Alert,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Menu,
  Select,
  Tooltip,
} from '@mui/material';
import {
  AUTO_COLLECT_STARTING,
  DEFAULT_CASE_MANAGEMENT_UUID,
  JOB_QUEUE_VIEW,
  START_SOCIAL_COMMENT_CAPTURE,
  STOP_CAPTURE_SESSION,
} from '../../services/constants';
import {
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import { debug } from '../../services/logger_services';
import { db } from '../../models/db/dexieDb';
import { Configuration } from '../../models/schemas/Configuration';
import { isSocialCommentCapturePage } from '../Content/modules/socialCommentPlatforms';

export default function Popup() {
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    chrome.runtime
      .sendMessage({ cmd: STOP_CAPTURE_SESSION })
      .then((response) => {
        if (!response?.completed) {
          void debug('Unable to stop capture when popup opened', response?.error);
        }
      })
      .catch((error) => {
        void debug('Unable to stop capture when popup opened', error);
      });
  }, []);

  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      showLoader();
      try{
      }
      catch(e){
        // do nothing
      }
      finally{
        setIsLoading(false);
        hideLoader();
      }
    }

    fetchData();
  }, []);

  if (isLoading) {
    return <div></div>;
  }
  return <LargeButtonGrid />;
}

function LargeButtonGrid() {
  const [caseManagementRecords, setCaseManagementRecords] = useState([]);
  const [activeCaseManagementUuid, setActiveCaseManagementUuid] = useState('');
  const [isLoadingCases, setIsLoadingCases] = useState(true);
  const [caseManagementError, setCaseManagementError] = useState(null);
  const [isCaseDetailsOpen, setIsCaseDetailsOpen] = useState(false);
  const [activeTabUrl, setActiveTabUrl] = useState('');
  const [isStartingComments, setIsStartingComments] = useState(false);
  const [isStoppingCapture, setIsStoppingCapture] = useState(false);
  const [isCaptureStarted, setIsCaptureStarted] = useState(false);
  const [commentCaptureMessage, setCommentCaptureMessage] = useState(null);
  const [commentCaptureError, setCommentCaptureError] = useState(false);
  const [discoveryPluginTypes, setDiscoveryPluginTypes] = useState([]);
  const [discoveryPluginTypesError, setDiscoveryPluginTypesError] = useState(null);

  useEffect(() => {
    let isMounted = true;

    const loadCases = async () => {
      try {
        const [records, configuration] = await Promise.all([
          db.caseManagement.orderBy('name').toArray(),
          Configuration.getConfiguration(),
        ]);
        const storedUuid = configuration.activeCaseManagementUuid;
        const storedCase = records.find((record) => record.id === storedUuid);
        const selectedUuid = storedCase?.id ??
          (configuration.activeCaseManagementInitialized === true
            ? ''
            : records.find((record) => record.id === DEFAULT_CASE_MANAGEMENT_UUID)?.id ?? '');

        if (isMounted) {
          setCaseManagementRecords(records);
          setActiveCaseManagementUuid(selectedUuid);
          setCaseManagementError(null);
        }

        const persistedUuid = selectedUuid || null;
        if (
          configuration.activeCaseManagementInitialized !== true ||
          storedUuid !== persistedUuid
        ) {
          await Configuration.setConfiguration({
            ...configuration,
            activeCaseManagementUuid: persistedUuid,
            activeCaseManagementInitialized: true,
          });
        }
      } catch (loadError) {
        if (isMounted) {
          setCaseManagementError(`Unable to load cases: ${String(loadError)}`);
        }
      } finally {
        if (isMounted) setIsLoadingCases(false);
      }
    };

    void loadCases();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    db.discoveryPlugin.toArray()
      .then((plugins) => {
        const pluginTypes = Array.from(
          new Set(
            plugins
              .map((plugin) => plugin.pluginType?.trim())
              .filter(Boolean)
          )
        ).sort((left, right) => left.localeCompare(right));
        if (isMounted) {
          setDiscoveryPluginTypes(pluginTypes);
          setDiscoveryPluginTypesError(null);
        }
      })
      .catch((error) => {
        if (isMounted) {
          setDiscoveryPluginTypesError(
            `Unable to load Discovery Plugin types: ${String(error)}`
          );
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    chrome.tabs
      .query({ active: true, lastFocusedWindow: true })
      .then(([activeTab]) => {
        if (isMounted) setActiveTabUrl(activeTab?.url ?? '');
      })
      .catch((error) => {
        if (isMounted) {
          setCommentCaptureError(true);
          setCommentCaptureMessage(`Unable to check the active tab: ${String(error)}`);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleActiveCaseChange = async (event) => {
    const selectedUuid = event.target.value || null;
    try {
      const configuration = await Configuration.getConfiguration();
      await Configuration.setConfiguration({
        ...configuration,
        activeCaseManagementUuid: selectedUuid,
        activeCaseManagementInitialized: true,
      });
      setActiveCaseManagementUuid(selectedUuid ?? '');
      setCaseManagementError(null);
    } catch (saveError) {
      setCaseManagementError(`Unable to set the active case: ${String(saveError)}`);
    }
  };

  const handleCaptureVisibleComments = async () => {
    setIsStartingComments(true);
    setCommentCaptureMessage(null);
    setCommentCaptureError(false);

    try {
      const [activeTab] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      if (activeTab?.id == null) {
        throw new Error('No active browser tab is available.');
      }
      if (!isSocialCommentCapturePage(activeTab.url ?? '')) {
        setActiveTabUrl(activeTab.url ?? '');
        throw new Error('Open a supported social page to capture comments.');
      }

      setActiveTabUrl(activeTab.url ?? '');
      const response = await chrome.runtime.sendMessage({
        cmd: START_SOCIAL_COMMENT_CAPTURE,
      });
      if (!response?.started) {
        throw new Error(response?.error ?? 'The comment capture could not be started.');
      }

      setIsCaptureStarted(true);
      setCommentCaptureMessage(
        'Capture started. It will continue after the popup closes.'
      );
    } catch (captureError) {
      setCommentCaptureError(true);
      setCommentCaptureMessage(
        captureError instanceof Error ? captureError.message : String(captureError)
      );
    } finally {
      setIsStartingComments(false);
    }
  };

  const handleStopCapture = async () => {
    setIsStoppingCapture(true);
    setCommentCaptureMessage(null);
    setCommentCaptureError(false);
    try {
      const response = await chrome.runtime.sendMessage({
        cmd: STOP_CAPTURE_SESSION,
      });
      if (!response?.completed) {
        throw new Error(response?.error ?? 'The capture could not be stopped.');
      }
      setIsCaptureStarted(false);
      setCommentCaptureMessage(
        response.stopped
          ? 'Stop requested. Any in-progress save will finish before capture ends.'
          : 'No capture is active on this tab.'
      );
    } catch (stopError) {
      setCommentCaptureError(true);
      setCommentCaptureMessage(
        stopError instanceof Error ? stopError.message : String(stopError)
      );
    } finally {
      setIsStoppingCapture(false);
    }
  };

  const canCaptureComments = isSocialCommentCapturePage(activeTabUrl);
  const activeCaseName = caseManagementRecords.find(
    (record) => record.id === activeCaseManagementUuid
  )?.name;
  const openExtensionPage = (path) => {
    void chrome.tabs.create({ url: chrome.runtime.getURL(path) });
  };
  const openWikiPage = (url) => {
    void chrome.tabs.create({ url });
  };
  const [automationsButton, discoveryPluginsButton, configurationsButton] = [
    {
      title: 'Automations',
      toolTipTitle: 'Tired of doing it the hard way? Try out the automation features; like bulk collect.',
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki/Setting-Up-And-Running-Automations',
      menuItems: [
        { value: 'automation.html?view=bulk_automation', label: 'Bulk Automation' },
        { value: 'automation.html?view=scheduled_automation', label: 'Scheduled Automation' },
        { value: `automation.html?view=${JOB_QUEUE_VIEW}`, label: 'Job Queue' },
      ],
      onSelect: openExtensionPage,
    },
    {
      title: 'Discovery Plugins',
      toolTipTitle: 'Learn about discovery plugins and how they can save your time through pre-existing automations.',
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki/Discovery-Plugins-Tutorial',
      menuItems: discoveryPluginTypes.map((pluginType) => ({
        value: `options.html?view=discoveryPlugin&pluginType=${encodeURIComponent(pluginType)}`,
        label: pluginType,
      })),
      onSelect: openExtensionPage,
    },
    {
      title: 'Configurations',
      toolTipTitle: 'Adjust a variety of configurations, settings, and options.',
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki',
      menuItems: [
        { value: 'options.html?view=apiKey', label: 'API Keys' },
        { value: 'options.html?view=browser', label: 'Browser Settings' },
        { value: 'options.html?view=selector', label: 'Selectors' },
        { value: 'options.html?view=sync', label: 'Sync (Pro)' },
        { value: 'options.html?view=tag', label: 'Tags' },
      ],
      onSelect: openExtensionPage,
    },
  ];
  const buttons = [
    {
      title: 'Deep Save (Alt+S)',
      toolTipTitle: `Collect a single screen shot and all the content of the web page. Press Alt+S to take a deep save..`,
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki/Collecting-Web-Content',
      onClick: () => {
        chrome.runtime.sendMessage({ cmd: 'deepSave' }).then(response => {
          processNotification({
            title: 'Deep Save Collected',
            message: `A deep save has been collected. You can press Alt+S to collect a deep save.`,
            type: 'success',
          });
        });
      }
    },
    {
      title: 'Dashboard (Alt+X)',
      toolTipTitle: `Search by free text and filters, export, and import your data from Your Rapport. Alt+X to open the dashboard.`,
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki',
      onClick: async () =>
        await chrome.tabs.create({ url: chrome.runtime.getURL('search.html') }),
    },
    {
      title: 'Autoscroll Collect (Alt+A)',
      toolTipTitle: `Autoscroll collect has started. Press this button again or use Stop Capture (Alt+Shift+S). It will stop when it hits the bottom.`,
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki/Collecting-Web-Content',
      onClick: () => {
        (async () => {
          await chrome.runtime.sendMessage({ cmd: AUTO_COLLECT_STARTING });
          processNotification({
            title: 'Autoscroll Collect Started',
            message: `Autoscroll collect has started. Press this button again or use Stop Capture (Alt+Shift+S). It will stop when it hits the bottom.`,
            type: 'success',
          });
        })();
        return true;
      },
    },
    automationsButton,
    {
      title: isStartingComments
        ? 'Starting capture...'
        : isCaptureStarted
          ? 'Capture Started'
          : 'Capture All',
      toolTipTitle: `Expand visible comments and replies, save one screenshot per viewport to the active case, and scroll until the page ends.`,
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki/Collecting-Web-Content',
      onClick: handleCaptureVisibleComments,
      disabled:
        isStartingComments ||
        isCaptureStarted ||
        !canCaptureComments,
    },
    configurationsButton,
    {
      title: 'Quick Scan (Alt+Q)',
      toolTipTitle: `Scans the open page for your pre-existing selectors. The Extension pin will show the counts.`,
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki/quick-scan-your-rapport',
      onClick: () => {
        getActiveTab().then(activeTab => {
          chrome.runtime.sendMessage({ cmd: 'quickScan', requestId: crypto.randomUUID() }, response => {
            debug(response);
          });
        })
      },
    },
    discoveryPluginsButton,
    {
      title: isStoppingCapture ? 'Stopping...' : 'Stop Capture',
      toolTipTitle: 'Stop comment capture or autoscroll collection on the active tab (Alt+Shift+S).',
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki/Collecting-Web-Content',
      onClick: handleStopCapture,
      disabled: isStoppingCapture,
      isStop: true,
    },
    {
      title: 'Change Log',
      toolTipTitle: 'View the Your Rapport project wiki.',
      wikiUrl: 'https://github.com/yooper/your-rapport/wiki',
      onClick: () => openWikiPage('https://github.com/yooper/your-rapport/wiki'),
    },
  ];

  return (
    <Grid container spacing={2}>
      <Grid item xs={12}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <FormControl fullWidth size="small" sx={{ flex: 1, minWidth: 0 }}>
          <InputLabel id="popup-active-case-label">Active case</InputLabel>
          <Select
            labelId="popup-active-case-label"
            label="Active case"
            value={activeCaseManagementUuid}
            onChange={handleActiveCaseChange}
            disabled={isLoadingCases || isStartingComments || isCaptureStarted}
          >
            <MenuItem value="">No active case</MenuItem>
            {caseManagementRecords.map((record) => (
              <MenuItem key={record.id} value={record.id}>
                {record.name}
              </MenuItem>
            ))}
          </Select>
          </FormControl>
          <Tooltip title="About the active case">
            <IconButton
              aria-label="About the active case"
              onClick={() => setIsCaseDetailsOpen(true)}
            >
              <InfoOutlinedIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Manage cases">
            <IconButton
              aria-label="Manage cases"
              onClick={() => openExtensionPage('search.html?view=cases')}
            >
              <FolderOpenIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Grid>
      <Dialog
        open={isCaseDetailsOpen}
        onClose={() => setIsCaseDetailsOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Active case</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {activeCaseName
              ? `New captures will be saved to “${activeCaseName}”.`
              : 'No case is selected. New captures will not be assigned to a case.'}
            {' '}Use this selector to choose the case for new captures. You can
            create, edit, and organize cases in Case Management.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsCaseDetailsOpen(false)}>Close</Button>
          <Button
            onClick={() => {
              setIsCaseDetailsOpen(false);
              openExtensionPage('search.html?view=cases');
            }}
            variant="contained"
          >
            Manage cases
          </Button>
        </DialogActions>
      </Dialog>
      {discoveryPluginTypesError ? (
        <Grid item xs={12}>
          <Alert severity="error" variant="outlined" sx={{ py: 0.5 }}>
            {discoveryPluginTypesError}
          </Alert>
        </Grid>
      ) : null}
      {buttons.map((button) => (
        <Grid item xs={6} key={button.title}>
          {button.menuItems ? (
            <PopupMenuButton button={button} openWikiPage={openWikiPage} />
          ) : (
            <PopupActionButton button={button} openWikiPage={openWikiPage} />
          )}
        </Grid>
      ))}
      {caseManagementError ? (
        <Grid item xs={12}>
          <Alert severity="error" variant="outlined" sx={{ py: 0.5 }}>
            {caseManagementError}
          </Alert>
        </Grid>
      ) : null}
      {commentCaptureMessage ? (
        <Grid item xs={12}>
          <Alert
            severity={commentCaptureError ? 'error' : 'success'}
            variant="outlined"
            sx={{ py: 0.5 }}
          >
            {commentCaptureMessage}
          </Alert>
        </Grid>
      ) : null}
      <Grid item xs={12}>
        <BasicTable />
      </Grid>
    </Grid>
  );
}

function PopupMenuButton({ button, openWikiPage }) {
  const [anchorEl, setAnchorEl] = useState(null);
  const isOpen = Boolean(anchorEl);

  return (
    <Box sx={{ position: 'relative', width: '100%' }}>
      <Tooltip title={button.toolTipTitle}>
        <ButtonBase
          aria-haspopup="menu"
          aria-expanded={isOpen ? 'true' : undefined}
          onClick={(event) => setAnchorEl(event.currentTarget)}
          sx={{
            width: '100%',
            height: 50,
            borderRadius: 2,
            border: '1px solid #ccc',
            boxShadow: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            color: '#fff',
            p: 2,
          }}
        >
          <Typography variant="h6">{button.title}</Typography>
        </ButtonBase>
      </Tooltip>
      <PopupInfoAdornment
        title={button.title}
        wikiUrl={button.wikiUrl}
        openWikiPage={openWikiPage}
      />
      <Menu
        anchorEl={anchorEl}
        open={isOpen}
        onClose={() => setAnchorEl(null)}
      >
        {button.menuItems.length > 0 ? (
          button.menuItems.map((item) => (
            <MenuItem
              key={item.value}
              onClick={() => {
                setAnchorEl(null);
                button.onSelect(item.value);
              }}
            >
              {item.label}
            </MenuItem>
          ))
        ) : (
          <MenuItem disabled>No Discovery Plugin types available</MenuItem>
        )}
      </Menu>
    </Box>
  );
}

function PopupActionButton({ button, openWikiPage }) {
  return (
    <Box sx={{ position: 'relative', width: '100%' }}>
      <Tooltip title={button.toolTipTitle}>
        <ButtonBase
          onClick={button.onClick}
          disabled={button.disabled}
          color="primary"
          sx={{
            width: '100%',
            height: 50,
            borderRadius: 2,
            border: '1px solid #ccc',
            boxShadow: 2,
            backgroundColor: button.isStop ? 'error.main' : undefined,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            color: '#fff',
            p: 2,
            '&.Mui-disabled': { opacity: 0.5 },
            '&:hover': {
              backgroundColor: button.isStop ? 'error.dark' : undefined,
            },
          }}
        >
          <Typography variant="h6">{button.title}</Typography>
        </ButtonBase>
      </Tooltip>
      <PopupInfoAdornment
        title={button.title}
        wikiUrl={button.wikiUrl}
        openWikiPage={openWikiPage}
      />
    </Box>
  );
}

function PopupInfoAdornment({ title, wikiUrl, openWikiPage }) {
  return (
    <Tooltip title={`Read ${title} documentation in the project wiki`}>
      <IconButton
        aria-label={`Read ${title} documentation`}
        size="small"
        onClick={() => openWikiPage(wikiUrl)}
        sx={{
          position: 'absolute',
          top: '50%',
          right: 4,
          transform: 'translateY(-50%)',
          color: '#fff',
        }}
      >
        <InfoOutlinedIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}

function BasicTable() {
  const [isLoading, setIsLoading] = useState(true);
  const [capturedOn, setCapturedOn] = useState(null);

  useEffect(() => {
    async function fetchData() {
      showLoader();
      setIsLoading(true);
      const currentUrl = new URL((await getActiveTab()).url);
      const baseUrl = currentUrl.origin + currentUrl.pathname;
      debug(`base url is ${baseUrl}`);
      const rapports = await db.rapport.orderBy('updatedOn').reverse().toArray();
      const found = rapports.find((r) => r.url?.startsWith(baseUrl));
      if (found) {
        debug(`found last captured on ${found.url}`);
        setCapturedOn(found.createdOnLocalTime);
      } else {
        setCapturedOn('NEVER');
      }

      setIsLoading(false);
      hideLoader();
    }

    fetchData();
  }, []);

  return (
    <TableContainer component={Paper}>
      <Table aria-label="vertical table">
        <TableBody>
          <TableRow>
            <TableCell component="th" scope="row">
              Last Captured On:
            </TableCell>
            <TableCell>{isLoading ? '....' : capturedOn}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
