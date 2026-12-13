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
  CAPTURE_VISIBLE_COMMENTS_PORT,
  CAPTURE_VISIBLE_TAB,
  PING_CONTENT_SCRIPT,
  PAGE_INFO,
  PAGE_INITIALIZED,
  STOP_CAPTURE_SESSION,
} from '../../services/constants';
import { getVisibleText } from './modules/visibleElements';
import { IBulkAutomationRecord, PageInfo } from '../../types';
import { debug } from '../../services/logger_services';
import { autoScroller, stopAutoScroller } from './modules/autoScroller';
import { getScrollElement } from './modules/scrolling';
import {
  captureVisibleSocialComments,
  expandVisibleSocialComments,
  isSocialCommentCaptureTarget,
} from './modules/socialComments';
import { getSocialCommentPlatform } from './modules/socialCommentPlatforms';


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

interface SocialCommentCaptureProgress {
  type: 'progress';
  phase: 'expanding' | 'capturing' | 'scrolling';
  screen: number;
  screenshotsCaptured: number;
  commentsCaptured: number;
}

interface SocialCommentCaptureSummary {
  stopped: boolean;
  screenshotsCaptured: number;
  commentsCaptured: number;
}

const COMMENT_CAPTURE_SCROLL_SETTLE_MS = 850;
const COMMENT_CAPTURE_BOTTOM_SETTLE_MS = 1_200;

function getScrollMetrics(scroller: HTMLElement) {
  const documentScrollElement =
    document.scrollingElement ?? document.documentElement;
  const viewportHeight =
    scroller === documentScrollElement
      ? window.innerHeight
      : scroller.clientHeight || window.innerHeight;
  const scrollHeight = scroller === documentScrollElement
    ? Math.max(scroller.scrollHeight, document.body?.scrollHeight ?? 0)
    : scroller.scrollHeight;
  return {
    scrollTop: scroller.scrollTop,
    viewportHeight,
    scrollHeight,
    maxScrollTop: Math.max(0, scrollHeight - viewportHeight),
  };
}

function waitForPageScroll(delayMs: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, delayMs));
}

async function captureSocialCommentsThroughPage(
  url: string,
  shouldStop: () => boolean,
  report: (progress: SocialCommentCaptureProgress) => void
): Promise<SocialCommentCaptureSummary> {
  let screenshotsCaptured = 0;
  let commentsCaptured = 0;
  let viewportCount = 0;
  let activeScroller: HTMLElement | null = null;
  const platform = getSocialCommentPlatform(url);
  if (!isSocialCommentCaptureTarget(url)) {
    throw new Error('Open a supported social post or reel before starting comment capture.');
  }

  while (!shouldStop()) {
    viewportCount += 1;
    let expandedControlCount = 0;
    let expansion = await expandVisibleSocialComments(url);

    while (!shouldStop()) {
      expandedControlCount += expansion.expandedControlCount;
      report({
        type: 'progress',
        phase: 'expanding',
        screen: viewportCount,
        screenshotsCaptured,
        commentsCaptured,
      });

      if (!expansion.expansionLimitReached) break;
      if (expansion.expandedControlCount === 0) {
        throw new Error('Comment expansion stopped while matching controls remained.');
      }
      expansion = await expandVisibleSocialComments(url);
    }

    if (shouldStop()) break;

    const socialCommentCapture = captureVisibleSocialComments(
      url,
      { ...expansion, expandedControlCount, expansionLimitReached: false },
      true
    );
    if (!socialCommentCapture) {
      throw new Error('The current page is not supported for comment capture.');
    }

    if (platform !== 'facebook' || socialCommentCapture.comments.length > 0) {
      report({
        type: 'progress',
        phase: 'capturing',
        screen: viewportCount,
        screenshotsCaptured,
        commentsCaptured,
      });

      const response = await chrome.runtime.sendMessage({
        cmd: CAPTURE_VISIBLE_TAB,
        pageInfo: {
          ...getPageInfo(),
          socialCommentCapture,
          sequence: screenshotsCaptured,
        },
      });
      if (!response?.completed) {
        throw new Error(response?.error ?? 'The viewport screenshot could not be saved.');
      }

      screenshotsCaptured += 1;
      commentsCaptured += socialCommentCapture.comments.length;
    }

    report({
      type: 'progress',
      phase: 'scrolling',
      screen: viewportCount,
      screenshotsCaptured,
      commentsCaptured,
    });

    const scroller = getScrollElement(activeScroller, platform === 'facebook');
    activeScroller = scroller;
    const beforeScroll = getScrollMetrics(scroller);
    let nextScrollTop = Math.min(
      beforeScroll.scrollTop + beforeScroll.viewportHeight,
      beforeScroll.maxScrollTop
    );

    if (nextScrollTop <= beforeScroll.scrollTop + 1) {
      await waitForPageScroll(COMMENT_CAPTURE_BOTTOM_SETTLE_MS);
      if (shouldStop()) break;

      const afterSettle = getScrollMetrics(scroller);
      if (
        afterSettle.maxScrollTop <= beforeScroll.scrollTop + 1 &&
        afterSettle.scrollHeight <= beforeScroll.scrollHeight + 1
      ) {
        break;
      }
      nextScrollTop = Math.min(
        beforeScroll.scrollTop + beforeScroll.viewportHeight,
        afterSettle.maxScrollTop
      );
    }

    if (nextScrollTop > beforeScroll.scrollTop + 1) {
      scroller.scrollTo({
        top: nextScrollTop,
        left: 0,
        behavior: 'instant' as ScrollBehavior,
      });
      await waitForPageScroll(COMMENT_CAPTURE_SCROLL_SETTLE_MS);
    }
  }

  if (platform === 'facebook' && commentsCaptured === 0 && !shouldStop()) {
    throw new Error('No comments were found on this Facebook post or reel.');
  }

  return {
    stopped: shouldStop(),
    screenshotsCaptured,
    commentsCaptured,
  };
}

// --- Initialization ---------------------------------------------------------

//const port = chrome.runtime.connect({name: "your-rapport-port"});
let isRunning = false;


chrome.runtime.onMessage.addListener((msg: any, sender, sendResponse) => {
  setAutomation(msg);
  setTab(msg);
  switch(msg.cmd){
    case PING_CONTENT_SCRIPT: {
      sendResponse({ ready: true });
      return false;
    }
    case CAPTURE_VISIBLE_COMMENTS: {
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
    }
    case PAGE_INFO: {
      const pageInfo = getPageInfo();
      sendResponse({pageInfo});
      return true;
    }
    case STOP_CAPTURE_SESSION: {
      sendResponse({ stopped: stopAutoScroller() });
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

let isCapturingSocialComments = false;

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== CAPTURE_VISIBLE_COMMENTS_PORT) return;

  let stopRequested = false;
  let connected = true;
  let started = false;

  const report = (progress: SocialCommentCaptureProgress) => {
    if (!connected) return;
    try {
      port.postMessage(progress);
    } catch (error) {
      stopRequested = true;
      void debug('Comment capture progress delivery failed', error);
    }
  };

  port.onDisconnect.addListener(() => {
    connected = false;
    stopRequested = true;
  });

  port.onMessage.addListener((message: { action?: string }) => {
    if (message.action === 'stop') {
      stopRequested = true;
      return;
    }
    if (message.action !== 'start' || started) return;
    started = true;

    if (isCapturingSocialComments) {
      port.postMessage({
        type: 'error',
        error: 'A comment capture session is already running in this tab.',
      });
      port.disconnect();
      return;
    }

    isCapturingSocialComments = true;
    void captureSocialCommentsThroughPage(
      window.location.href,
      () => stopRequested,
      report
    ).then((summary) => {
      if (connected) port.postMessage({ type: 'complete', ...summary });
    }).catch((error: unknown) => {
      if (connected) {
        port.postMessage({
          type: 'error',
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }).finally(() => {
      isCapturingSocialComments = false;
      if (connected) port.disconnect();
    });
  });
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
