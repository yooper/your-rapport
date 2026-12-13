import * as React from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { Tooltip } from '@mui/material';
import { createTab } from '../utilities/loaders';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Menu from '@mui/material/Menu';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Link,
} from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import { useEffect, useState } from 'react';
import { getUser } from '../models/schemas/User';
import SyncIcon from '@mui/icons-material/Sync';
import SyncDisabledIcon from '@mui/icons-material/SyncDisabled';
import { Configuration } from '../models/schemas/Configuration';
import SecurityIcon from '@mui/icons-material/Security';
import { allSitesAccessApproved, requestAllSitesAccess } from '../services/manifest_permissions';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { db } from '../models/db/dexieDb';

const siteAccessGuideUrl =
  'https://github.com/yooper/your-rapport/wiki/Setting-Up-And-Running-Automations';

const getGeminiTooltipColor = (status) => {
  switch (status) {
    case 'available':
      return 'success';
    case 'downloading':
      return 'info';
    case 'downloadable':
      return 'warning';
    default:
      return 'error';
  }
};

export default function TopAppBar() {
  const [anchorEl, setAnchorEl] = React.useState(null);
  const open = Boolean(anchorEl);
  const [auth, setAuth] = React.useState(true);
  const [configuration, setConfiguration] = useState({})
  const [hasPermission, setHasPermission] = useState(null);
  const [permissionDialogOpen, setPermissionDialogOpen] = useState(false);
  const [isRequestingPermission, setIsRequestingPermission] = useState(false);
  const [permissionRequestError, setPermissionRequestError] = useState(null);
  const [hasGeminiEnabled, setHasGeminiEnabled] = useState(false);
  const [geminiTooltip, setGeminiTooltip] = useState('')

  useEffect(() => {
    async function fetchData(){
      const user = await getUser();
      setAuth(user && user.verify() ? true : false);
      setConfiguration(await Configuration.getConfiguration());
      const result = await LanguageModel.availability({ languages: ["en"] })
      setGeminiTooltip(result)
      setHasGeminiEnabled(result === 'available');
    }
    fetchData();
  }, []);

  useEffect(() => {
    let isMounted = true;
    allSitesAccessApproved()
      .then((isApproved) => {
        if (isMounted) setHasPermission(isApproved);
      })
      .catch((error) => {
        if (isMounted) {
          setHasPermission(null);
          setPermissionRequestError(
            `Unable to check website access: ${String(error)}`
          );
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleRequestWebsiteAccess = async () => {
    setIsRequestingPermission(true);
    setPermissionRequestError(null);
    try {
      const isApproved = await requestAllSitesAccess();
      setHasPermission(isApproved);
      if (isApproved) {
        setPermissionDialogOpen(false);
      } else {
        setPermissionRequestError(
          'Website access was not approved. You can try again whenever you want to use automations.'
        );
      }
    } catch (error) {
      setPermissionRequestError(
        `Chrome could not complete the access request: ${String(error)}`
      );
    } finally {
      setIsRequestingPermission(false);
    }
  };

  const permissionTooltip =
    hasPermission === true ? (
      <Box sx={{ maxWidth: 280 }}>
        <Typography variant="body2">
          Website access is enabled for scheduled and bulk automations and
          page extraction.
        </Typography>
        <Link
          href={siteAccessGuideUrl}
          target="_blank"
          rel="noreferrer"
          color="inherit"
        >
          Read the automation guide
        </Link>
      </Box>
    ) : hasPermission === false ? (
      <Box sx={{ maxWidth: 280 }}>
        <Typography variant="body2">
          Website access is required for scheduled and bulk automations and
          page extraction. Click to review and approve Chrome’s site-access
          prompt.
        </Typography>
        <Link
          href={siteAccessGuideUrl}
          target="_blank"
          rel="noreferrer"
          color="inherit"
        >
          Read the automation guide
        </Link>
      </Box>
    ) : permissionRequestError ? (
      <Box sx={{ maxWidth: 280 }}>
        <Typography variant="body2">
          Website access status could not be checked. Click to review the
          access options.
        </Typography>
        <Link
          href={siteAccessGuideUrl}
          target="_blank"
          rel="noreferrer"
          color="inherit"
        >
          Read the automation guide
        </Link>
      </Box>
    ) : (
      'Checking website access…'
    );


  const menuItems = [
    { name: 'support', label: 'Support This App($3 per month)', url: 'https://buy.stripe.com/4gM5kDbRcgWW8d7gLedAk00', title:'Help support this app and make this menu item disappear.' },
    { name: 'search', label: 'Dashboard', url: '/search.html', title:'Search, filter, and explore your collection' },
    { name: 'cases', label: 'Case Management', url: '/search.html?view=cases', title:'Organize saved captures into cases and manage evidence.' },
    { name: 'automations', label: 'Automations', url: '/automation.html', title:'Manage the back log of automations that are queued up to run.' },
    { name: 'options', label: 'Configurations', url: '/options.html', title:'Configure settings, add Api Keys, Tags, Selectors, install Discovery Plugins and more' },
    { name: 'discoveryPlugin', label: 'Discovery Plugins', url: '/options.html?view=discoveryPlugin', title:'Adjust which discovery plugins are active or set to run automatically.' },
    { name: 'documentation', label: 'Documentation', url: 'https://github.com/yooper/your-rapport/wiki', title:'Adjust which discovery plugins are active or set to run automatically.' },
    { name: 'logOut', label: 'Log Out', url: '/login.html?logout=true', title:'Log out of the application.' },
  ];

  const getMenuItems = async() => {
    const user = await getUser();

    if(!user){
      menuItems.filter(m => m.name !== 'logOut')
    }
    else{
      menuItems.filter(m => m.name !== 'support')
    }

  }

  const handleMenu = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = async(event) => {
    setAnchorEl(null);
    const { optionValue } = event.currentTarget.dataset;
    const found = menuItems.find((menuItem) => menuItem.name === optionValue);
    if(found){
      createTab(found.url, '_blank');
    }

    if(found.name === 'automations'){
      // stop all automations from running
      const automations = await db.bulkAutomation.toArray();
      automations.forEach(a => {
        // flagged to run
        if(a.active && !a.ranOn){
          a.active = false;
        }
      })
      await db.bulkAutomation.bulkPut(automations);
    }

  }

  return (
    <Box sx={{ flexGrow: 1 }}>
      <AppBar position="static">
        <Toolbar>
          <IconButton
            onClick={handleMenu}
            aria-controls="menu-appbar"
            aria-haspopup="true"
          >
                <img alt="Your Rapport" src="/icon-48.png" />
          </IconButton>
          <Menu
            id="main-menu"
            anchorEl={anchorEl}
            keepMounted
            open={open}
            onClose={handleClose}
          >
          {getMenuItems() &&
            menuItems.map((menuItem) => (
            <Tooltip title={menuItem.title}>
              <MenuItem
                aria-label={menuItem.title}
                key={menuItem.label}
                onClick={handleClose}
                data-option-value={menuItem.name}
              >
                {menuItem.label}
              </MenuItem>
            </Tooltip>
            ))}
          </Menu>
          <span>&nbsp;&nbsp;&nbsp;</span>
          <Typography variant="h5" component="div" sx={{ flexGrow: 1 }}>
            Your Rapport
          </Typography>
          <div>

          </div>
          {hasPermission !== true ? (
            <Tooltip title={permissionTooltip} placement="bottom">
              <IconButton
                size="large"
                aria-label="Review and approve website access"
                color="inherit"
                onClick={() => {
                  setPermissionRequestError(null);
                  setPermissionDialogOpen(true);
                }}
              >
                <SecurityIcon
                  color={hasPermission === false ? 'error' : 'primary'}
                  sx={
                    hasPermission === false
                      ? {
                          animation: 'site-access-pulse 1.5s ease-in-out infinite',
                          '@keyframes site-access-pulse': {
                            '0%, 100%': {
                              transform: 'scale(1)',
                              opacity: 0.8,
                            },
                            '50%': {
                              transform: 'scale(1.4)',
                              opacity: 1,
                            },
                          },
                          '@media (prefers-reduced-motion: reduce)': {
                            animation: 'none',
                          },
                        }
                      : undefined
                  }
                />
              </IconButton>
            </Tooltip>
          ) : null}

          <Dialog
            open={permissionDialogOpen}
            onClose={() => setPermissionDialogOpen(false)}
            maxWidth="sm"
            fullWidth
          >
            <DialogTitle>
              {hasPermission
                ? 'Website access is enabled'
                : 'Enable website access'}
            </DialogTitle>
            <DialogContent>
              <DialogContentText>
                {hasPermission
                  ? 'Your Rapport uses website access to open pages and collect data for scheduled and bulk automations and page extraction. You can manage this access in Chrome’s extension settings.'
                  : 'Your Rapport needs optional access to all websites so scheduled and bulk automations can open pages and page extraction can work across sites. Select Continue to show Chrome’s permission prompt; you can approve or decline there.'}
              </DialogContentText>
              {permissionRequestError ? (
                <Alert severity="error" sx={{ mt: 2 }}>
                  {permissionRequestError}
                </Alert>
              ) : null}
              <Link
                href={siteAccessGuideUrl}
                target="_blank"
                rel="noreferrer"
                sx={{ display: 'inline-block', mt: 2 }}
              >
                Read the automation guide
              </Link>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setPermissionDialogOpen(false)}>
                Close
              </Button>
              {hasPermission ? (
                <Button
                  onClick={() =>
                    chrome.tabs.create({
                      url: `chrome://extensions/?id=${chrome.runtime.id}`,
                    })
                  }
                >
                  Manage access in Chrome
                </Button>
              ) : (
                <Button
                  onClick={handleRequestWebsiteAccess}
                  disabled={isRequestingPermission}
                  variant="contained"
                >
                  {isRequestingPermission
                    ? 'Waiting for Chrome…'
                    : 'Continue to Chrome prompt'}
                </Button>
              )}
            </DialogActions>
          </Dialog>


          <Tooltip
            title={ 'Gemini Nano is ' + geminiTooltip}>
            <IconButton
              size="large"
              aria-label=""
              color="inherit"
              onClick={async() => {
                if(geminiTooltip === 'downloadable') {
                  chrome.runtime.sendMessage({cmd: 'installGemini'})
                }                
              }}
            >
              <AutoAwesomeIcon color={getGeminiTooltipColor(geminiTooltip)}/>
            </IconButton>
          </Tooltip>


          {auth && configuration.syncBackgroundEnabled ? (
            <Tooltip title={'Local data sync is active'}>
              <IconButton
                size="large"
                aria-label="Local data sync is active."
                color="inherit"
                onClick={() => createTab('https://github.com/yooper/your-rapport/wiki/Pro-features')}
              >
                <SyncIcon color={'info'} />
              </IconButton>
            </Tooltip>
              ) : (

            <Tooltip title={'Local data sync is inactive, upgrade to the Pro to active the local data sync feature. Or log in.'}>
              <IconButton
                size="large"
                aria-label="User has not been authenticated. Pro features are unavailable."
                color="inherit"
                onClick={() => createTab(`https://github.com/yooper/your-rapport/wiki/Pro-features`)}
              >
                <SyncDisabledIcon color={'info'} />
              </IconButton>
            </Tooltip>
            )
           }
          { auth ? (
            <Tooltip title={'Thank you for your support, all pro features are enabled.'}>
              <IconButton
                size="large"
                aria-label="User has been authenticated. Pro options enabled."
                color="inherit"
                onClick={() => createTab('https://github.com/yooper/your-rapport/wiki/Pro-features')}
              >
                <PersonIcon color={'info'}/>
              </IconButton>
            </Tooltip>
          ) : (
            <Tooltip title={'User is not authenticated, pro options are not available.'}>
              <IconButton
                size="large"
                aria-label="User has not been authenticated. Pro features are unavailable."
                color="inherit"
                onClick={() => createTab(`chrome-extension://${chrome.runtime.id}/login.html`)}
              >
                <PersonOffIcon color={'info'} />
              </IconButton>
            </Tooltip>
          )}
        </Toolbar>
      </AppBar>
    </Box>
  );
}
