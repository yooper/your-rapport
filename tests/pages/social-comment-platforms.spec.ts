import { expect, test } from '@playwright/test';
import {
  getSocialCommentPlatform,
  isSocialCommentCapturePage,
} from '../../src/pages/Content/modules/socialCommentPlatforms';

test('identifies supported social hosts without accepting lookalike domains', () => {
  expect(getSocialCommentPlatform('https://www.facebook.com/post/1')).toBe('facebook');
  expect(isSocialCommentCapturePage('https://www.facebook.com/reel/1747561996430778/')).toBe(true);
  expect(isSocialCommentCapturePage('https://www.facebook.com/numberartist/videos/1764495010926874/')).toBe(true);
  expect(isSocialCommentCapturePage('https://www.facebook.com/EspirituChicano/posts/pfbid123')).toBe(true);
  expect(isSocialCommentCapturePage('https://www.facebook.com/')).toBe(false);
  expect(isSocialCommentCapturePage('https://www.facebook.com/EspirituChicano')).toBe(false);
  expect(getSocialCommentPlatform('https://youtu.be/video')).toBe('youtube');
  expect(getSocialCommentPlatform('https://old.reddit.com/r/example')).toBe('reddit');
  expect(getSocialCommentPlatform('https://www.tiktok.com/@user/video/1')).toBe('tiktok');
  expect(getSocialCommentPlatform('https://x.com/user/status/1')).toBe('x');
  expect(getSocialCommentPlatform('https://www.instagram.com/p/1')).toBe('instagram');
  expect(getSocialCommentPlatform('https://www.linkedin.com/posts/example')).toBe('linkedin');
  expect(getSocialCommentPlatform('https://t.me/channel/123')).toBe('telegram');
  expect(getSocialCommentPlatform('https://web.telegram.org/k/#@channel')).toBe('telegram');
  expect(getSocialCommentPlatform('https://discord.com/channels/1/2')).toBe('discord');
  expect(getSocialCommentPlatform('https://discordapp.com/channels/1/2')).toBe('discord');
  expect(getSocialCommentPlatform('https://notfacebook.com/')).toBeNull();
  expect(getSocialCommentPlatform('https://notlinkedin.com/')).toBeNull();
  expect(getSocialCommentPlatform('not a url')).toBeNull();
  expect(isSocialCommentCapturePage('https://x.com/user')).toBe(false);
  expect(isSocialCommentCapturePage('https://x.com/user/status/1')).toBe(true);
  expect(isSocialCommentCapturePage('chrome://extensions')).toBe(false);
});
