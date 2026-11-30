/* eslint-disable @typescript-eslint/no-unused-vars */
/*
 * @license
 * @Copyright Baker Street Enterprises LLC
 * All rights reserved. Copying, distributing or modifying of software is prohibited for commercial purposes.
 * Please contact support@bakerstreet.llc for assistance
 */

import {
  ACTIVATE_AUTOMATION,
  ACTIVATE_CAPTURE,
  AUTOMATION_RUNNING,
  BULK_AUTOMATION,
  CAPTURE_VISIBLE_COMMENTS,
  CAPTURE_VISIBLE_TAB,
  PAGE_INFO,
  PAGE_INITIALIZED, STOPPED,
} from '../../services/constants';
import { getVisibleText } from './modules/visibleElements';
import { IBulkAutomationRecord, PageInfo } from '../../types';
import { debug } from '../../services/logger_services';
import { autoScroller } from './modules/autoScroller';
import {
  captureVisibleSocialComments,
  expandVisibleSocialComments,
} from './modules/socialComments';


export const pageUuid: string = crypto.randomUUID();

/**
 * Used to track the automation that initiated the page
 */
let _automation: IBulkAutomationRecord|null = null;

function setAutomation(msg: any){
  if('automation' in msg){
    _automation = msg.automation;
  }
}

function getAutomation(): IBulkAutomationRecord|null
{
  return _automation;
}

let _tab: any = null;

function setTab(msg: any){
  if('tab' in msg){
    _tab = msg.tab;
  }
}

function getTab(){
  return _tab
}


// --- Helpers ----------------------------------------------------------------

/**
 * Build the current page info snapshot.
 */
export function getPageInfo(): PageInfo {
  return {
    uuid: pageUuid,
    title: document.title,
    contentType: document.contentType,
    html: document.documentElement.innerHTML,
    url: document.URL,
    screenShotCount: 0,
    visibleText: getVisibleText(),
    visibleHtml: '',
    text: document.documentElement.innerText,
    createdOn: Date.now(),
    tab: getTab(),
    automation: getAutomation(),
    sequence: 0
  };
}


// --- Initialization ---------------------------------------------------------

//const port = chrome.runtime.connect({name: "your-rapport-port"});
let isRunning = false;


chrome.runtime.onMessage.addListener((msg: any, sender, sendResponse) => {
  setAutomation(msg);
  setTab(msg);
  switch(msg.cmd){
    case CAPTURE_VISIBLE_COMMENTS:
      void (async () => {
        try {
          const expansion = await expandVisibleSocialComments(window.location.href);
          const socialCommentCapture = captureVisibleSocialComments(
            window.location.href,
            expansion
          );
          if (!socialCommentCapture) {
            sendResponse({
              completed: false,
              error: `No supported visible comments were found on this screen. Expanded ${expansion.expandedControlCount} control(s).`,
            });
            return;
          }

          const response = await chrome.runtime.sendMessage({
            cmd: CAPTURE_VISIBLE_TAB,
            pageInfo: { ...getPageInfo(), socialCommentCapture },
          });
          sendResponse({
            ...response,
            commentsCaptured: socialCommentCapture.comments.length,
            platform: socialCommentCapture.platform,
            expandedControlCount: expansion.expandedControlCount,
            expansionLimitReached: expansion.expansionLimitReached,
          });
        } catch (error) {
          sendResponse({
            completed: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      })();
      return true;
    case PAGE_INFO: {
      const pageInfo = getPageInfo();
      sendResponse({pageInfo});
      return true;
    }
    case ACTIVATE_AUTOMATION:
    case ACTIVATE_CAPTURE: {
      autoScroller(msg);
      sendResponse({isRunning: true, msg, pageInfo: getPageInfo()});
      return true;
    }
    default: {
      const defaultPageInfo = getPageInfo();
      sendResponse({isRunning: false, msg, pageInfo: defaultPageInfo});
      autoScroller(msg)
      debug('default', {msg, pageInfo: defaultPageInfo})
      break;
    }

  }

});

const signInHandler = (): void => {
  const links = document.querySelectorAll<HTMLAnchorElement>('.yr-sign-in-link');
  links.forEach((link) => {
    link.addEventListener('click', async(e: MouseEvent) => {
      e.preventDefault();
      const url = link.href;
      const response = await chrome.runtime.sendMessage({ cmd: 'createTab', url });
    });
  });
};

// special case for doing authentication
if (window.location.hostname === "bakerstreet.llc") {
    signInHandler();
}
