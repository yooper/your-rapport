import type {
  SocialCommentCapture,
  SocialCommentPlatform,
  SocialCommentSnapshot,
} from '../../../types';
import {
  getSocialCommentPlatform,
  isSocialCommentCapturePage,
} from './socialCommentPlatforms';
import { getScrollElement, isScrollable } from './scrolling';

type PlatformAdapter = {
  platform: SocialCommentPlatform;
  commentSelector: string;
  authorSelector: string;
  textSelector: string;
  timestampSelector: string;
  reactionSelector: string;
  expandSelector: string;
  expandPattern: RegExp;
};

const platformAdapters: Record<SocialCommentPlatform, PlatformAdapter> = {
  facebook: {
    platform: 'facebook',
    commentSelector: '[data-testid="comment"], [aria-label*="Comment by"]',
    authorSelector: 'a[role="link"]',
    textSelector: '[data-ad-preview="message"], [dir="auto"]',
    timestampSelector: 'time, abbr[title]',
    reactionSelector: '[aria-label*="reaction"], [aria-label*="Like"]',
    expandSelector: 'button, [role="button"], a[role="button"]',
    expandPattern: /(?:view|see|show|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies)|responses?)/i,
  },
  youtube: {
    platform: 'youtube',
    commentSelector: 'ytd-comment-view-model, ytd-comment-renderer',
    authorSelector: '#author-text',
    textSelector: '#content-text',
    timestampSelector: '#published-time-text, time',
    reactionSelector: '#vote-count-middle',
    expandSelector: 'ytd-comment-replies-renderer button, ytd-comment-thread-renderer button, ytd-comments button, ytd-comments [role="button"]',
    expandPattern: /(?:view|show|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
  reddit: {
    platform: 'reddit',
    commentSelector: 'shreddit-comment, [data-testid="comment"]',
    authorSelector: 'a[slot="author"], a[href*="/user/"], a[href*="/u/"]',
    textSelector: '[slot="comment"], [data-testid="comment"]',
    timestampSelector: 'time',
    reactionSelector: '[aria-label*="vote"], [aria-label*="upvote"]',
    expandSelector: 'button, [role="button"], a[role="button"]',
    expandPattern: /(?:load|show|view|continue|see|more|expand)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies)|thread)/i,
  },
  tiktok: {
    platform: 'tiktok',
    commentSelector: '[data-e2e="comment-item"]',
    authorSelector: '[data-e2e="comment-username-1"] a, [data-e2e="comment-username-1"]',
    textSelector: '[data-e2e="comment-level-1"], [data-e2e="comment-text"]',
    timestampSelector: 'time',
    reactionSelector: '[data-e2e="comment-like-count"]',
    expandSelector: '[data-e2e="comment-item"] button, [data-e2e="comment-item"] [role="button"], button',
    expandPattern: /(?:view|see|show|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
  x: {
    platform: 'x',
    commentSelector: 'article[data-testid="tweet"]',
    authorSelector: '[data-testid="User-Name"] a',
    textSelector: '[data-testid="tweetText"]',
    timestampSelector: 'time',
    reactionSelector: '[data-testid="like"]',
    expandSelector: 'main button, main [role="button"]',
    expandPattern: /(?:show|view)\s+(?:more\s+)?(?:repl(?:y|ies)|responses?|this thread|hidden replies)/i,
  },
  instagram: {
    platform: 'instagram',
    commentSelector: 'article ul li',
    authorSelector: 'a[href^="/"]',
    textSelector: 'span',
    timestampSelector: 'time',
    reactionSelector: '[aria-label*="like"], [aria-label*="Like"]',
    expandSelector: 'article button, article [role="button"], article a[role="button"]',
    expandPattern: /(?:view|see|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
  linkedin: {
    platform: 'linkedin',
    commentSelector: '.comments-comment-item, [data-urn*="comment"]',
    authorSelector: '.comments-comment-item__actor-link, a[href*="/in/"]',
    textSelector: '.comments-comment-item__main-content, .comments-comment-item-content-body, [data-test-id="comment-content"]',
    timestampSelector: 'time, .comments-comment-item__timestamp',
    reactionSelector: '[aria-label*="reaction"], [aria-label*="Like"]',
    expandSelector: 'button, [role="button"], a[role="button"]',
    expandPattern: /(?:load|view|show|see)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
  telegram: {
    platform: 'telegram',
    commentSelector: '.tgme_widget_message, .bubble[data-mid]',
    authorSelector: '.tgme_widget_message_owner_name, .peer-title, [class*="sender-title"]',
    textSelector: '.tgme_widget_message_text, .message-content, .text-content',
    timestampSelector: '.tgme_widget_message_date time, time, .time',
    reactionSelector: '.tgme_widget_message_reactions, [aria-label*="reaction"]',
    expandSelector: 'button, [role="button"], a[role="button"]',
    expandPattern: /(?:load|view|show|see)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
  discord: {
    platform: 'discord',
    commentSelector: 'li[id^="chat-messages-"], [id^="chat-messages-"], [class*="messageListItem"]',
    authorSelector: '[id^="message-username-"], [class*="username"]',
    textSelector: '[id^="message-content-"], [class*="messageContent"]',
    timestampSelector: 'time',
    reactionSelector: '[class*="reaction"]',
    expandSelector: 'button, [role="button"], a[role="button"]',
    expandPattern: /(?:view|show|load)\s+(?:all\s+)?(?:\d+\s+)?(?:more\s+)?(?:comments?|repl(?:y|ies))/i,
  },
};

const MAX_EXPANSION_CLICKS = 20;
const MAX_EXPANSION_DURATION_MS = 30_000;
const EXPANSION_SETTLE_DELAY_MS = 650;
const DOM_QUIET_DELAY_MS = 350;
const MAX_EXPANSION_WAIT_MS = 1_500;
const generatedCommentIds = new WeakMap<Element, string>();
let nextGeneratedCommentId = 0;

export interface SocialCommentExpansionResult {
  platform: SocialCommentPlatform | null;
  expandedControlCount: number;
  expansionLimitReached: boolean;
}

function isInViewport(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  const view = element.ownerDocument.defaultView;
  if (!(rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < (view?.innerHeight ?? 0) &&
    rect.left < (view?.innerWidth ?? 0))) {
    return false;
  }
  if (!view) return false;

  let ancestor = getComposedParent(element);
  while (ancestor) {
    const style = view.getComputedStyle(ancestor);
    const ancestorRect = ancestor.getBoundingClientRect();
    const clipsX = ['auto', 'scroll', 'hidden', 'clip', 'overlay'].includes(
      style.overflowX
    );
    const clipsY = ['auto', 'scroll', 'hidden', 'clip', 'overlay'].includes(
      style.overflowY
    );
    if (
      (clipsX &&
        (rect.right <= ancestorRect.left || rect.left >= ancestorRect.right)) ||
      (clipsY &&
        (rect.bottom <= ancestorRect.top || rect.top >= ancestorRect.bottom))
    ) {
      return false;
    }
    ancestor = getComposedParent(ancestor);
  }

  return true;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function queryAllDeep(root: Document | ShadowRoot | Element, selector: string): Element[] {
  const matches = new Set(Array.from(root.querySelectorAll(selector)));
  const doc = root instanceof Document ? root : root.ownerDocument;
  const view = doc.defaultView;
  if (!view) return Array.from(matches);

  if (root instanceof view.HTMLElement && root.shadowRoot) {
    queryAllDeep(root.shadowRoot, selector).forEach((match) => matches.add(match));
  }

  const walker = doc.createTreeWalker(root, view.NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();

  while (node) {
    const element = node as HTMLElement;
    if (element instanceof view.HTMLElement && element.shadowRoot) {
      queryAllDeep(element.shadowRoot, selector).forEach((match) => matches.add(match));
    }
    node = walker.nextNode();
  }

  return Array.from(matches);
}

function getComposedParent(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function closestComposed(element: Element, selector: string): Element | null {
  let current: Element | null = element;
  while (current) {
    if (current.matches(selector)) return current;
    current = getComposedParent(current);
  }
  return null;
}

function stableId(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `visible-${(hash >>> 0).toString(16)}`;
}

function parseCount(value: string | null | undefined): number | null {
  const normalized = normalizeText(value).replace(/,/g, '').toLowerCase();
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*([kmb])?/);
  if (!match) return null;
  const multiplier = match[2] === 'k' ? 1_000 : match[2] === 'm' ? 1_000_000 : match[2] === 'b' ? 1_000_000_000 : 1;
  return Math.round(Number(match[1]) * multiplier);
}

function getControlLabel(element: Element): string {
  const ariaLabel = element.getAttribute('aria-label');
  const title = element.getAttribute('title');
  return normalizeText(ariaLabel || title || element.textContent);
}

export function isSocialCommentCaptureTarget(url: string): boolean {
  const platform = getSocialCommentPlatform(url);
  if (!platform) return false;
  if (platform !== 'facebook' || isSocialCommentCapturePage(url)) {
    return isSocialCommentCapturePage(url);
  }

  const adapter = platformAdapters.facebook;
  return queryAllDeep(document, '[role="dialog"], [aria-modal="true"]').some(
    (dialog) =>
      queryAllDeep(dialog, adapter.commentSelector).some((comment) =>
        Boolean(getText(comment, adapter.textSelector))
      ) ||
      queryAllDeep(dialog, adapter.expandSelector).some((control) =>
        adapter.expandPattern.test(getControlLabel(control))
      )
  );
}

function isDisabled(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  return Boolean(view && element instanceof view.HTMLButtonElement &&
    (element.disabled || element.getAttribute('aria-disabled') === 'true')) ||
    element.getAttribute('aria-disabled') === 'true';
}

function getExpansionSignature(
  element: Element,
  adapter: PlatformAdapter,
  postUrl: string,
  label: string
): string {
  const comment = closestComposed(element, adapter.commentSelector);
  const context = comment
    ? getElementId(comment, adapter, postUrl)
    : element.parentElement?.textContent ?? label;
  return `${adapter.platform}|${context}|${label.toLowerCase()}`;
}

async function waitForExpansion(control: Element): Promise<void> {
  const doc = control.ownerDocument;
  const view = doc.defaultView;
  if (!view || typeof view.MutationObserver !== 'function') return;

  await new Promise<void>((resolve) => {
    let minimumDelayElapsed = false;
    let sawMutation = false;
    let quietTimer: number | undefined;
    let minimumTimer = 0;
    let maximumTimer = 0;
    let observer: MutationObserver | undefined;
    const finish = () => {
      observer?.disconnect();
      if (quietTimer !== undefined) view.clearTimeout(quietTimer);
      view.clearTimeout(minimumTimer);
      view.clearTimeout(maximumTimer);
      resolve();
    };

    observer = new view.MutationObserver(() => {
      sawMutation = true;
      if (minimumDelayElapsed) {
        if (quietTimer !== undefined) view.clearTimeout(quietTimer);
        quietTimer = view.setTimeout(finish, DOM_QUIET_DELAY_MS);
      }
    });

    minimumTimer = view.setTimeout(() => {
      minimumDelayElapsed = true;
      if (sawMutation) {
        quietTimer = view.setTimeout(finish, DOM_QUIET_DELAY_MS);
      } else {
        finish();
      }
    }, EXPANSION_SETTLE_DELAY_MS);
    maximumTimer = view.setTimeout(finish, MAX_EXPANSION_WAIT_MS);
    const roots: Node[] = doc.body ? [doc.body] : [];
    const controlRoot = control.getRootNode();
    if (controlRoot instanceof view.ShadowRoot) roots.push(controlRoot);
    roots.forEach((root) =>
      observer?.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    );
  });
}

export async function expandVisibleSocialComments(
  url: string
): Promise<SocialCommentExpansionResult> {
  const platform = getSocialCommentPlatform(url);
  if (!platform) {
    return { platform: null, expandedControlCount: 0, expansionLimitReached: false };
  }
  if (!isSocialCommentCaptureTarget(url)) {
    return { platform, expandedControlCount: 0, expansionLimitReached: false };
  }

  const adapter = platformAdapters[platform];

  const startTime = Date.now();
  const expandedControls = new Set<string>();
  let expandedControlCount = 0;
  let hasMatchingControl = false;

  while (
    expandedControlCount < MAX_EXPANSION_CLICKS &&
    Date.now() - startTime < MAX_EXPANSION_DURATION_MS
  ) {
    const control = queryAllDeep(document, adapter.expandSelector).find((candidate) => {
      if (!isInViewport(candidate) || isDisabled(candidate)) return false;
      const label = getControlLabel(candidate);
      if (!adapter.expandPattern.test(label)) return false;
      return !expandedControls.has(
        getExpansionSignature(candidate, adapter, url, label)
      );
    });

    if (!control) break;

    const label = getControlLabel(control);
    expandedControls.add(getExpansionSignature(control, adapter, url, label));
    const view = control.ownerDocument.defaultView;
    if (!view || !(control instanceof view.HTMLElement)) {
      break;
    }
    const scrollPositions = new Map<
      HTMLElement,
      { left: number; top: number }
    >();
    if (platform === 'facebook') {
      const scrollElement = getScrollElement(null, true);
      scrollPositions.set(scrollElement, {
        left: scrollElement.scrollLeft,
        top: scrollElement.scrollTop,
      });

      let ancestor: Element | null = control;
      while (ancestor) {
        if (
          ancestor instanceof view.HTMLElement &&
          isScrollable(ancestor) &&
          !scrollPositions.has(ancestor)
        ) {
          scrollPositions.set(ancestor, {
            left: ancestor.scrollLeft,
            top: ancestor.scrollTop,
          });
        }
        ancestor = getComposedParent(ancestor);
      }
    }
    control.click();

    expandedControlCount += 1;
    await waitForExpansion(control);
    scrollPositions.forEach((position, element) => {
      if (
        element.isConnected &&
        (element.scrollLeft !== position.left ||
          element.scrollTop !== position.top)
      ) {
        element.scrollTo(position.left, position.top);
      }
    });
  }

  if (
    expandedControlCount >= MAX_EXPANSION_CLICKS ||
    Date.now() - startTime >= MAX_EXPANSION_DURATION_MS
  ) {
    hasMatchingControl = queryAllDeep(document, adapter.expandSelector).some((candidate) => {
      if (!isInViewport(candidate) || isDisabled(candidate)) return false;
      const label = getControlLabel(candidate);
      return adapter.expandPattern.test(label) &&
        !expandedControls.has(
          getExpansionSignature(candidate, adapter, url, label)
        );
    });
  }

  return {
    platform,
    expandedControlCount,
    expansionLimitReached: hasMatchingControl,
  };
}

function getText(element: Element, selector: string): string {
  const matchedText = queryAllDeep(element, selector)
    .map((match) => normalizeText(match.textContent))
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)[0];
  if (matchedText) return matchedText;

  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll('button, [role="button"], time, svg').forEach((child) => child.remove());
  return normalizeText(clone.textContent);
}

function getElementId(element: Element, adapter: PlatformAdapter, postUrl: string): string {
  const declaredId = element.getAttribute('data-commentid') ||
    element.getAttribute('data-comment-id') ||
    element.getAttribute('id');
  if (declaredId) return declaredId;

  const existingId = generatedCommentIds.get(element);
  if (existingId) return existingId;

  const generatedId = stableId(
    `${adapter.platform}|${postUrl}|${getText(element, adapter.textSelector)}|${++nextGeneratedCommentId}`
  );
  generatedCommentIds.set(element, generatedId);
  return generatedId;
}

function extractComment(
  element: Element,
  adapter: PlatformAdapter,
  postUrl: string
): SocialCommentSnapshot | null {
  const text = getText(element, adapter.textSelector);
  if (!text) return null;

  const author = queryAllDeep(element, adapter.authorSelector)[0];
  const authorName = normalizeText(author?.textContent) || null;
  const authorHrefValue = author?.getAttribute('href');
  let authorHref: string | null = null;
  if (authorHrefValue) {
    try {
      const resolvedAuthorHref = new URL(authorHrefValue, postUrl);
      if (resolvedAuthorHref.protocol === 'http:' || resolvedAuthorHref.protocol === 'https:') {
        authorHref = resolvedAuthorHref.href;
      }
    } catch {
      authorHref = null;
    }
  }
  const timestampElement = queryAllDeep(element, adapter.timestampSelector)[0];
  const timestamp = timestampElement?.getAttribute('datetime') ??
    timestampElement?.getAttribute('title') ??
    normalizeText(timestampElement?.textContent) ??
    null;
  const reactionElement = queryAllDeep(element, adapter.reactionSelector)[0];
  const reactions = parseCount(
    reactionElement?.getAttribute('aria-label') ?? reactionElement?.textContent
  );
  const declaredParentId =
    element.getAttribute('data-parent-comment-id') ||
    element.getAttribute('data-parent-id');
  const parentElement = closestComposed(
    getComposedParent(element) ?? element,
    adapter.commentSelector
  );
  const parentCommentId = declaredParentId ??
    (parentElement ? getElementId(parentElement, adapter, postUrl) : null);

  return {
    id: getElementId(element, adapter, postUrl),
    parentCommentId,
    authorName,
    authorUrl: authorHref,
    text,
    timestamp: timestamp || null,
    reactions,
    rawHtml: element.outerHTML,
  };
}

export function captureVisibleSocialComments(
  url: string,
  expansion: SocialCommentExpansionResult = {
    platform: null,
    expandedControlCount: 0,
    expansionLimitReached: false,
  },
  includeEmpty = false
): SocialCommentCapture | null {
  const platform = getSocialCommentPlatform(url);
  if (!platform || !isSocialCommentCaptureTarget(url)) return null;

  const adapter = platformAdapters[platform];
  const visibleComments = Array.from(
    queryAllDeep(document, adapter.commentSelector)
  ).filter(isInViewport);

  if (platform === 'x' && /\/status\/[^/]+/.test(new URL(url).pathname)) {
    const postId = new URL(url).pathname.match(/\/status\/([^/]+)/)?.[1];
    if (postId) {
      visibleComments.splice(
        0,
        visibleComments.length,
        ...visibleComments.filter((element) => {
          const ownPostLink = element.querySelector('time')?.closest('a[href*="/status/"]');
          const ownPostHref = ownPostLink?.getAttribute('href');
          if (!ownPostHref) return true;
          let ownPostUrl: URL;
          try {
            ownPostUrl = new URL(ownPostHref, url);
          } catch {
            return true;
          }
          const ownPostId = ownPostUrl.pathname.match(/\/status\/([^/]+)/)?.[1];
          return ownPostId !== postId;
        })
      );
    }
  }

  const unique = new Map<string, SocialCommentSnapshot>();
  visibleComments.forEach((element) => {
    const comment = extractComment(element, adapter, url);
    if (comment) unique.set(comment.id, comment);
  });

  if (unique.size === 0 && !includeEmpty) return null;

  return {
    platform,
    postUrl: url,
    capturedAt: Date.now(),
    expandedControlCount: expansion.expandedControlCount,
    expansionLimitReached: expansion.expansionLimitReached,
    comments: Array.from(unique.values()),
  };
}
