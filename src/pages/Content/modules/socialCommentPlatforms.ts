import type { SocialCommentPlatform } from '../../../types';

export function getSocialCommentPlatform(url: string): SocialCommentPlatform | null {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') return null;
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'facebook.com' || host.endsWith('.facebook.com')) return 'facebook';
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
    if (host === 'reddit.com' || host.endsWith('.reddit.com')) return 'reddit';
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
    if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com')) return 'x';
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'instagram';
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'linkedin';
    if (
      host === 't.me' ||
      host.endsWith('.t.me') ||
      host === 'telegram.me' ||
      host.endsWith('.telegram.me') ||
      host === 'telegram.org' ||
      host.endsWith('.telegram.org')
    ) return 'telegram';
    if (
      host === 'discord.com' ||
      host.endsWith('.discord.com') ||
      host === 'discordapp.com' ||
      host.endsWith('.discordapp.com')
    ) return 'discord';
  } catch {
    return null;
  }
  return null;
}

export function isSocialCommentCapturePage(url: string): boolean {
  const platform = getSocialCommentPlatform(url);
  if (!platform) return false;
  if (platform !== 'x') return true;

  try {
    return /\/status\/[^/]+/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}
