import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

interface CapturedComment {
  authorName: string | null;
  text: string;
}

interface CapturedPageInfo {
  socialCommentCapture: {
    platform: string;
    comments: CapturedComment[];
  };
}

interface CapturedMessage {
  cmd: string;
  pageInfo?: CapturedPageInfo;
}

interface CaptureResponse {
  completed: boolean;
  commentsCaptured: number;
  platform: string;
  expandedControlCount: number;
  expansionLimitReached: boolean;
  stopped?: boolean;
}

interface TestPortMessage {
  action?: string;
  type?: string;
  phase?: string;
  stopped?: boolean;
  screenshotsCaptured?: number;
  commentsCaptured?: number;
}

interface TestPort {
  name: string;
  onMessage: {
    addListener(listener: (message: TestPortMessage) => void): void;
  };
  onDisconnect: {
    addListener(listener: () => void): void;
  };
  postMessage(message: TestPortMessage): void;
  disconnect(): void;
}

declare global {
  interface Window {
    __socialCommentsMessageHandler: (
      message: { cmd: string; delayMs?: number },
      sender: unknown,
      sendResponse: (response: CaptureResponse) => void
    ) => boolean | void;
    __socialCommentsLastMessage: CapturedMessage | null;
    __socialCommentsConnectHandler: (port: TestPort) => void;
    __socialCommentsSavedCaptures: CapturedMessage[];
  }
}

const contentScript = readFileSync(
  resolve(process.cwd(), 'build', 'contentScript.bundle.js'),
  'utf8'
);

async function prepareSocialPage(
  page: import('@playwright/test').Page,
  url: string
) {
  const origin = new URL(url).origin;
  await page.route(`${origin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body></body></html>' })
  );
  await page.goto(url);
  await page.evaluate(() => {
    const runtime = {
      onMessage: {
        addListener: (listener: Window['__socialCommentsMessageHandler']) => {
          window.__socialCommentsMessageHandler = listener;
        },
      },
      onConnect: {
        addListener: (listener: Window['__socialCommentsConnectHandler']) => {
          window.__socialCommentsConnectHandler = listener;
        },
      },
      sendMessage: async (message: CapturedMessage) => {
        window.__socialCommentsLastMessage = message;
        window.__socialCommentsSavedCaptures.push(message);
        return { completed: true };
      },
    };
    window.__socialCommentsSavedCaptures = [];
    Object.defineProperty(window, 'chrome', {
      configurable: true,
      value: { runtime },
    });
  });
  await page.addScriptTag({ content: contentScript });
}

test('content script captures visible comments through its message handler', async ({ page }) => {
  await prepareSocialPage(page, 'https://www.youtube.com/watch?v=fixture');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>ytd-comment-view-model { display: block; width: 400px; }</style>
      <ytd-comment-view-model data-comment-id="comment-1">
        <a id="author-text" href="/@alice">Alice</a>
        <div id="content-text">A visible comment</div>
      </ytd-comment-view-model>
    `;
  });

  const response = await page.evaluate(() =>
    new Promise<CaptureResponse>((resolve) => {
      window.__socialCommentsMessageHandler(
        { cmd: 'captureVisibleComments' },
        {},
        resolve
      );
    })
  );
  const savedPageInfo = await page.evaluate(
    () => window.__socialCommentsLastMessage?.pageInfo ?? null
  );

  expect(response).toMatchObject({
    completed: true,
    commentsCaptured: 1,
    platform: 'youtube',
    expandedControlCount: 0,
    expansionLimitReached: false,
  });
  expect(savedPageInfo?.socialCommentCapture.comments).toContainEqual(
    expect.objectContaining({
      authorName: 'Alice',
      text: 'A visible comment',
    })
  );
});

test('content script stops an active autoscroll collection', async ({ page }) => {
  await prepareSocialPage(page, 'https://www.youtube.com/watch?v=fixture');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <main style="height: 300px; width: 400px; overflow-y: auto">
        <div style="height: 3000px">Scrollable page content</div>
      </main>
    `;
  });

  const response = await page.evaluate(
    () =>
      new Promise<CaptureResponse>((resolve) => {
        window.__socialCommentsMessageHandler(
          { cmd: 'activateCapture', delayMs: 1000 },
          {},
          () => {
            window.__socialCommentsMessageHandler(
              { cmd: 'stopCaptureSession' },
              {},
              resolve
            );
          }
        );
      })
  );

  expect(response.stopped).toBe(true);
});

test('autoscroll uses a nested Discord message scroller', async ({ page }) => {
  await prepareSocialPage(page, 'https://discord.com/channels/1/2');
  await page.evaluate(() => {
    document.documentElement.style.cssText = 'height: 100%; overflow: hidden';
    document.body.style.cssText = 'height: 100%; margin: 0; overflow: hidden';
    document.body.innerHTML = `
      <main id="chat-feed" style="height: 300px; width: 600px; overflow-y: auto">
        <div style="height: 900px">Discord channel message history</div>
      </main>
    `;
  });

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.__socialCommentsMessageHandler(
          { cmd: 'activateCapture', delayMs: 10 },
          {},
          () => resolve()
        );
      })
  );

  await page.waitForFunction(
    () =>
      window.__socialCommentsSavedCaptures.some(
        (message) => message.cmd === 'autoCollectScrollbarStopped'
      )
  );
  const { captureCount, scrollTop } = await page.evaluate(() => ({
    captureCount: window.__socialCommentsSavedCaptures.filter(
      (message) => message.cmd === 'captureVisibleTab'
    ).length,
    scrollTop: document.querySelector<HTMLElement>('#chat-feed')?.scrollTop,
  }));

  expect(captureCount).toBeGreaterThan(1);
  expect(scrollTop).toBe(600);
});

test('content script captures LinkedIn comments', async ({ page }) => {
  await prepareSocialPage(page, 'https://www.linkedin.com/posts/example');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>.comments-comment-item { display: block; }</style>
      <div class="comments-comment-item" data-comment-id="linkedin-comment">
        <a class="comments-comment-item__actor-link" href="/in/alice">Alice</a>
        <div class="comments-comment-item__main-content">A LinkedIn comment</div>
      </div>
    `;
  });

  const response = await page.evaluate(() =>
    new Promise<CaptureResponse>((resolve) => {
      window.__socialCommentsMessageHandler(
        { cmd: 'captureVisibleComments' },
        {},
        resolve
      );
    })
  );
  const savedPageInfo = await page.evaluate(
    () => window.__socialCommentsLastMessage?.pageInfo ?? null
  );

  expect(response).toMatchObject({ completed: true, commentsCaptured: 1, platform: 'linkedin' });
  expect(savedPageInfo?.socialCommentCapture.comments[0]).toMatchObject({
    authorName: 'Alice',
    text: 'A LinkedIn comment',
  });
});

test('content script captures Telegram comments', async ({ page }) => {
  await prepareSocialPage(page, 'https://t.me/channel/123');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>.tgme_widget_message { display: block; }</style>
      <div class="tgme_widget_message" data-comment-id="telegram-comment">
        <a class="tgme_widget_message_owner_name">Alice</a>
        <div class="tgme_widget_message_text">A Telegram comment</div>
      </div>
    `;
  });

  const response = await page.evaluate(() =>
    new Promise<CaptureResponse>((resolve) => {
      window.__socialCommentsMessageHandler(
        { cmd: 'captureVisibleComments' },
        {},
        resolve
      );
    })
  );
  const savedPageInfo = await page.evaluate(
    () => window.__socialCommentsLastMessage?.pageInfo ?? null
  );

  expect(response).toMatchObject({ completed: true, commentsCaptured: 1, platform: 'telegram' });
  expect(savedPageInfo?.socialCommentCapture.comments[0]).toMatchObject({
    authorName: 'Alice',
    text: 'A Telegram comment',
  });
});

test('content script captures Discord messages', async ({ page }) => {
  await prepareSocialPage(page, 'https://discord.com/channels/1/2');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>[id^="chat-messages-"] { display: block; }</style>
      <li id="chat-messages-1">
        <span id="message-username-1">Alice</span>
        <div id="message-content-1">A Discord message</div>
      </li>
    `;
  });

  const response = await page.evaluate(() =>
    new Promise<CaptureResponse>((resolve) => {
      window.__socialCommentsMessageHandler(
        { cmd: 'captureVisibleComments' },
        {},
        resolve
      );
    })
  );
  const savedPageInfo = await page.evaluate(
    () => window.__socialCommentsLastMessage?.pageInfo ?? null
  );

  expect(response).toMatchObject({ completed: true, commentsCaptured: 1, platform: 'discord' });
  expect(savedPageInfo?.socialCommentCapture.comments[0]).toMatchObject({
    authorName: 'Alice',
    text: 'A Discord message',
  });
});

test('content script expands a visible comments control before capture', async ({ page }) => {
  await prepareSocialPage(page, 'https://www.youtube.com/watch?v=fixture');
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>ytd-comment-view-model, ytd-comments button { display: block; }</style>
      <ytd-comments>
        <button id="load">Show more comments</button>
      </ytd-comments>
    `;
    document.querySelector('#load')?.addEventListener('click', () => {
      const comment = document.createElement('ytd-comment-view-model');
      comment.setAttribute('data-comment-id', 'comment-2');
      comment.innerHTML = '<div id="content-text">Loaded comment</div>';
      document.querySelector('ytd-comments')?.append(comment);
      document.querySelector('#load')?.remove();
    });
  });

  const response = await page.evaluate(() =>
    new Promise<CaptureResponse>((resolve) => {
      window.__socialCommentsMessageHandler(
        { cmd: 'captureVisibleComments' },
        {},
        resolve
      );
    })
  );

  expect(response).toMatchObject({
    completed: true,
    commentsCaptured: 1,
    platform: 'youtube',
    expandedControlCount: 1,
    expansionLimitReached: false,
  });
  const savedPageInfo = await page.evaluate(
    () => window.__socialCommentsLastMessage?.pageInfo ?? null
  );
  expect(savedPageInfo?.socialCommentCapture.comments[0]?.text).toBe('Loaded comment');
});

test('content script expands Reddit controls labeled more replies', async ({ page }) => {
  await prepareSocialPage(
    page,
    'https://www.reddit.com/r/example/comments/fixture/post'
  );
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>shreddit-comment { display: block; }</style>
      <shreddit-comment-tree>
        <button id="load">More replies</button>
      </shreddit-comment-tree>
    `;
    document.querySelector('#load')?.addEventListener('click', () => {
      const comment = document.createElement('shreddit-comment');
      comment.innerHTML = '<div slot="comment">Loaded Reddit reply</div>';
      document.querySelector('shreddit-comment-tree')?.append(comment);
      document.querySelector('#load')?.remove();
    });
  });

  const response = await page.evaluate(() =>
    new Promise<CaptureResponse>((resolve) => {
      window.__socialCommentsMessageHandler(
        { cmd: 'captureVisibleComments' },
        {},
        resolve
      );
    })
  );
  const savedPageInfo = await page.evaluate(
    () => window.__socialCommentsLastMessage?.pageInfo ?? null
  );

  expect(response).toMatchObject({
    completed: true,
    commentsCaptured: 1,
    platform: 'reddit',
    expandedControlCount: 1,
    expansionLimitReached: false,
  });
  expect(savedPageInfo?.socialCommentCapture.comments[0]?.text).toBe(
    'Loaded Reddit reply'
  );
});

test('capture session saves a screenshot for each viewport until the page ends', async ({ page }) => {
  await prepareSocialPage(page, 'https://www.youtube.com/watch?v=fixture');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => {
    document.body.innerHTML = `
      <style>
        body { margin: 0; }
        ytd-comment-view-model { display: block; height: 80px; }
      </style>
      <ytd-comment-view-model data-comment-id="first">
        <div id="content-text">First viewport comment</div>
      </ytd-comment-view-model>
      <div style="height: 1200px"></div>
      <ytd-comment-view-model data-comment-id="last">
        <div id="content-text">Last viewport comment</div>
      </ytd-comment-view-model>
    `;
  });

  const result = await page.evaluate(() =>
    new Promise<TestPortMessage>((resolve) => {
      let receiveMessage: ((message: TestPortMessage) => void) | undefined;
      let disconnect: (() => void) | undefined;
      const port: TestPort = {
        name: 'captureVisibleCommentsPort',
        onMessage: {
          addListener: (listener) => {
            receiveMessage = listener;
          },
        },
        onDisconnect: {
          addListener: (listener) => {
            disconnect = listener;
          },
        },
        postMessage: (message) => {
          if (message.type === 'complete') resolve(message);
        },
        disconnect: () => disconnect?.(),
      };

      window.__socialCommentsConnectHandler(port);
      receiveMessage?.({ action: 'start' });
    })
  );
  const savedCaptures = await page.evaluate(
    () => window.__socialCommentsSavedCaptures
  );

  expect(result).toMatchObject({ stopped: false });
  expect(result.screenshotsCaptured).toBeGreaterThan(1);
  expect(savedCaptures).toHaveLength(result.screenshotsCaptured ?? 0);
  expect(savedCaptures.map((capture) => capture.pageInfo.socialCommentCapture.comments.length))
    .toContain(1);
  expect(savedCaptures.map((capture) => capture.pageInfo.sequence)).toEqual(
    savedCaptures.map((_capture, index) => index)
  );
});

test('capture session stops after the current viewport when requested', async ({ page }) => {
  await prepareSocialPage(page, 'https://www.youtube.com/watch?v=fixture');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => {
    document.body.innerHTML = '<div style="height: 3000px"></div>';
  });

  const result = await page.evaluate(() =>
    new Promise<TestPortMessage>((resolve) => {
      let receiveMessage: ((message: TestPortMessage) => void) | undefined;
      let disconnect: (() => void) | undefined;
      let stopSent = false;
      const port: TestPort = {
        name: 'captureVisibleCommentsPort',
        onMessage: {
          addListener: (listener) => {
            receiveMessage = listener;
          },
        },
        onDisconnect: {
          addListener: (listener) => {
            disconnect = listener;
          },
        },
        postMessage: (message) => {
          if (
            !stopSent &&
            message.type === 'progress' &&
            message.phase === 'scrolling'
          ) {
            stopSent = true;
            receiveMessage?.({ action: 'stop' });
          }
          if (message.type === 'complete') resolve(message);
        },
        disconnect: () => disconnect?.(),
      };

      window.__socialCommentsConnectHandler(port);
      receiveMessage?.({ action: 'start' });
    })
  );
  const savedCaptures = await page.evaluate(
    () => window.__socialCommentsSavedCaptures
  );

  expect(result).toMatchObject({ stopped: true, screenshotsCaptured: 1 });
  expect(savedCaptures).toHaveLength(1);
});
