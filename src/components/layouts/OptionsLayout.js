import * as React from 'react';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Unstable_Grid2';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import { useState } from 'react';
import ExtensionIcon from '@mui/icons-material/Extension';
import LocalOfferIcon from '@mui/icons-material/LocalOffer';
import WebIcon from '@mui/icons-material/Web';
import HelperPopover from '../HelperPopover';
import BrowserSettingsForm from '../forms/BrowserSettingsForm';
import SelectorDataTable from '../tables/SelectorDataTable';
import DiscoveryPluginDataTable from '../tables/DiscoveryPluginDataTable';
import TagDataTable from '../tables/TagDataTable';
import TagIcon from '@mui/icons-material/Tag';
import ApiKeyDataTable from '../tables/ApiKeyDataTable';
import ApiIcon from '@mui/icons-material/Api';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import IconButton from '@mui/material/IconButton';
import { Tooltip } from '@mui/material';
import { createTab } from '../../utilities/loaders';
import SyncIcon from '@mui/icons-material/Sync';
import SyncSettingsForm, { syncBackgroundSettings } from '../forms/SyncSettingsForm';
import SyncBackgroundSettingsForm from '../forms/SyncSettingsForm';


export default function OptionsLayout() {
  const urlParams = new URL(window.location.href).searchParams;
  const requestedPluginType = urlParams.get('pluginType') ?? '';

  const [selectedComponent, setSelectedComponent] = useState(
    urlParams.get('view') ?? 'browser'
  );
  const componentMap = [
    {
      label: 'Api Key',
      key: 'apiKey',
      message: 'Manage your local api keys that integrate with your third party plugins.',
      url: 'https://github.com/yooper/your-rapport/wiki/Api-Key-Management'
    },
    {
      label: 'Browser Settings',
      key: 'browser',
      message: 'Modify browser specific settings',
      url: 'https://github.com/yooper/your-rapport/wiki/Your-Rapport-Browser-Settings'
    },
    {
      label: 'Discovery Plugins',
      key: 'discoveryPlugin',
      message: 'Connect or enrich your data to other service providers. Autolinks data repositories to your selectors.',
      url: 'https://github.com/yooper/your-rapport/wiki/Discovery-Plugins-Tutorial'
    },
    {
      label: 'Selectors',
      key: 'selector',
      message: 'Manage your selectors through creation and deletion.',
      url: 'https://github.com/yooper/your-rapport/wiki/Your-Rapport-Selectors'
    },
    {
      label: 'Sync (Pro)',
      key: 'sync',
      message: 'Protect your data by syncing it to disk when it is collected or updated.',
      url: 'https://github.com/yooper/your-rapport/wiki/Your-Rapport-Sync'
    },
    {
      label: 'Tags',
      key: 'tag',
      message: 'Manage your tags used for annotating data',
      url: 'https://github.com/yooper/your-rapport/wiki/Your-Rapport-Tag-Management'
    },
  ];

  return (
    <Box sx={{ flexGrow: 1 }}>
      <Grid container spacing={2}>
        <Grid xs={2}>
          <List sx={{ color: 'white' }}>
            {componentMap.map((component, index) => (
              <ListItem
                key={component.label}
                disablePadding
                onClick={() => setSelectedComponent(component.key)}
              >
                <ListItemButton>
                  <ListItemIcon>
                    <IconMapper icon={component.key} />
                  </ListItemIcon>
                  <IconButton>
                    <Tooltip title={'Click to learn more..'}>
                      <OpenInNewIcon onClick={(e) => {
                        e.stopPropagation();
                        // open a tab to the wiki page for this subject
                        createTab(component.url);
                      }}/>
                    </Tooltip>
                  </IconButton>
                  <IconButton>
                    <HelperPopover message={component.message} />
                  </IconButton>
                  &nbsp;
                  <ListItemText primary={component.label} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Grid>
        <Grid xs={10}>
          <Renderer
            selectedComponent={selectedComponent}
            pluginType={requestedPluginType}
          />
        </Grid>
      </Grid>
    </Box>
  );
}

function IconMapper(props) {
  switch (props.icon) {
    case 'apiKey':
      return <ApiIcon />
    case 'browser':
      return <WebIcon />;
    case 'discoveryPlugin':
      return <ExtensionIcon />;
    case 'selector':
      return <LocalOfferIcon />;
    case 'sync':
      return <SyncIcon />
    case 'tag':
      return <TagIcon />;
    default:
      return <WebIcon />;
  }
}


// You can also override / extend settings here
const settings = [
  ...syncBackgroundSettings,
  // add more items later without changing the form
  // {
  //   kind: "toggle",
  //   key: "someOtherFlag" as any,
  //   label: "Some Other Flag",
  // },
];



function Renderer(props) {
  switch (props.selectedComponent) {
    case 'apiKey':
      return <ApiKeyDataTable />;
    case 'browser':
      return <BrowserSettingsForm />;
    case 'discoveryPlugin':
      return <DiscoveryPluginDataTable pluginType={props.pluginType} />;
    case 'selector':
      return <SelectorDataTable />;
    case 'sync':
      return <SyncBackgroundSettingsForm  settings={settings}/>;
    case 'tag':
      return <TagDataTable />;
    default:
      return <div>Unknown setting</div>;
  }
}
