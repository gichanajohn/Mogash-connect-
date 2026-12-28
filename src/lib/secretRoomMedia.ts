import { supabase } from './supabase';

export type SecretMediaKind = 'image' | 'video' | 'audio' | 'poll' | 'meta';

export interface SecretPollOption {
  id: string;
  label: string;
}

export interface SecretPollPayload {
  question: string;
  options: SecretPollOption[];
}

export interface SecretMediaAttachment {
  id: string;
  url: string;
  kind: SecretMediaKind;
  name?: string;
  poll?: SecretPollPayload;
  spoiler?: boolean;
}

export type SecretLinkPlatform =
  | 'youtube'
  | 'vimeo'
  | 'tiktok'
  | 'twitch'
  | 'dailymotion'
  | 'streamable'
  | 'gdrive'
  | 'spotify'
  | 'apple_music'
  | 'soundcloud'
  | 'audiomack'
  | 'reddit'
  | 'twitter'
  | 'instagram'
  | 'facebook'
  | 'direct_video'
  | 'direct_audio'
  | 'direct_image'
  | 'webpage';

export interface SecretLinkAttachment {
  url: string;
  platform: SecretLinkPlatform;
  siteName: string;
  title: string;
  description?: string;
  image?: string;
  embedUrl?: string;
  directMediaUrl?: string;
  frameable?: boolean;
}

const URL_REGEX = /https?:\/\/[^\s<>"'`]+/gi;

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(URL_REGEX) ?? [];
  const clean: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const trimmed = raw.replace(/[),.;!?]+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const canonical = parsed.toString();
      if (!seen.has(canonical)) {
        seen.add(canonical);
        clean.push(canonical);
      }
    } catch {
      // ignore invalid URLs
    }
  }
  return clean.slice(0, 8);
}

export function normalizeUrlInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isPlayableMediaLink(link: SecretLinkAttachment): boolean {
  return Boolean(
    link.embedUrl ||
      link.platform === 'direct_video' ||
      link.platform === 'direct_audio'
  );
}

export function getPlatformLabel(platform: SecretLinkPlatform): string {
  switch (platform) {
    case 'youtube':
      return 'YouTube';
    case 'vimeo':
      return 'Vimeo';
    case 'tiktok':
      return 'TikTok';
    case 'twitch':
      return 'Twitch';
    case 'dailymotion':
      return 'Dailymotion';
    case 'streamable':
      return 'Streamable';
    case 'gdrive':
      return 'Google Drive';
    case 'spotify':
      return 'Spotify';
    case 'apple_music':
      return 'Apple Music';
    case 'soundcloud':
      return 'SoundCloud';
    case 'audiomack':
      return 'Audiomack';
    case 'reddit':
      return 'Reddit';
    case 'twitter':
      return 'X / Twitter';
    case 'instagram':
      return 'Instagram';
    case 'facebook':
      return 'Facebook';
    case 'direct_video':
      return 'Video Stream';
    case 'direct_audio':
      return 'Audio Stream';
    case 'direct_image':
      return 'Image';
    default:
      return 'Web Link';
  }
}

export function classifySecretLink(rawUrl: string): SecretLinkAttachment {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      url: rawUrl,
      platform: 'webpage',
      siteName: 'Link',
      title: rawUrl,
      frameable: true,
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;
  const fullUrl = parsed.toString();

  // Direct video file extensions
  if (/\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(path)) {
    const fileLabel = decodeURIComponent(path.split('/').pop() || 'Video');
    return {
      url: fullUrl,
      platform: 'direct_video',
      siteName: host,
      title: fileLabel,
      directMediaUrl: fullUrl,
      frameable: true,
    };
  }

  // Direct audio file extensions
  if (/\.(mp3|wav|ogg|m4a|aac|flac)(\?|$)/i.test(path)) {
    const fileLabel = decodeURIComponent(path.split('/').pop() || 'Audio');
    return {
      url: fullUrl,
      platform: 'direct_audio',
      siteName: host,
      title: fileLabel,
      directMediaUrl: fullUrl,
      frameable: true,
    };
  }

  // Direct image file extensions
  if (/\.(jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(path)) {
    const fileLabel = decodeURIComponent(path.split('/').pop() || 'Image');
    return {
      url: fullUrl,
      platform: 'direct_image',
      siteName: host,
      title: fileLabel,
      image: fullUrl,
      frameable: true,
    };
  }

  // YouTube (standard, short, shorts, live, embed, music)
  if (host === 'youtu.be' || host.endsWith('youtube.com')) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = path.split('/').filter(Boolean)[0] || '';
    } else if (
      path.startsWith('/shorts/') ||
      path.startsWith('/embed/') ||
      path.startsWith('/live/')
    ) {
      videoId = path.split('/').filter(Boolean)[1] || '';
    } else {
      videoId = parsed.searchParams.get('v') || '';
    }
    videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (videoId) {
      return {
        url: fullUrl,
        platform: 'youtube',
        siteName: host.startsWith('music.') ? 'YouTube Music' : 'YouTube',
        title: 'YouTube Video',
        image: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1`,
        frameable: true,
      };
    }
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const idMatch = path.match(/\/(?:video\/)?(\d+)/);
    if (idMatch?.[1]) {
      return {
        url: fullUrl,
        platform: 'vimeo',
        siteName: 'Vimeo',
        title: 'Vimeo Video',
        embedUrl: `https://player.vimeo.com/video/${idMatch[1]}?autoplay=1`,
        frameable: true,
      };
    }
  }

  // Streamable
  if (host === 'streamable.com') {
    const code = path.split('/').filter(Boolean)[0];
    if (code && /^[a-zA-Z0-9]+$/.test(code)) {
      return {
        url: fullUrl,
        platform: 'streamable',
        siteName: 'Streamable',
        title: 'Streamable Clip',
        embedUrl: `https://streamable.com/e/${code}?autoplay=1`,
        frameable: true,
      };
    }
  }

  // Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const idMatch =
      host === 'dai.ly'
        ? path.match(/\/([a-zA-Z0-9]+)/)
        : path.match(/\/video\/([a-zA-Z0-9]+)/);
    if (idMatch?.[1]) {
      return {
        url: fullUrl,
        platform: 'dailymotion',
        siteName: 'Dailymotion',
        title: 'Dailymotion Video',
        embedUrl: `https://www.dailymotion.com/embed/video/${idMatch[1]}?autoplay=1`,
        frameable: true,
      };
    }
  }

  // Google Drive shared video/doc/file
  if (host === 'drive.google.com') {
    const fileMatch = path.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const idParam = parsed.searchParams.get('id');
    const fileId = fileMatch?.[1] || (idParam ? idParam.replace(/[^a-zA-Z0-9_-]/g, '') : '');
    if (fileId) {
      return {
        url: fullUrl,
        platform: 'gdrive',
        siteName: 'Google Drive',
        title: 'Shared Drive Media',
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
        frameable: true,
      };
    }
  }

  // TikTok
  if (host.endsWith('tiktok.com')) {
    const vidMatch = path.match(/\/video\/(\d+)/);
    if (vidMatch?.[1]) {
      return {
        url: fullUrl,
        platform: 'tiktok',
        siteName: 'TikTok',
        title: 'TikTok Video',
        embedUrl: `https://www.tiktok.com/embed/v2/${vidMatch[1]}`,
        frameable: true,
      };
    }
  }

  // Spotify tracks / albums / playlists / episodes
  if (host === 'open.spotify.com') {
    const cleanPath = path.replace(/^\/intl-[a-z-]+/i, '');
    const spMatch = cleanPath.match(/^\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/);
    if (spMatch) {
      return {
        url: fullUrl,
        platform: 'spotify',
        siteName: 'Spotify',
        title: `Spotify ${spMatch[1].charAt(0).toUpperCase() + spMatch[1].slice(1)}`,
        embedUrl: `https://open.spotify.com/embed/${spMatch[1]}/${spMatch[2]}?theme=0`,
        frameable: true,
      };
    }
  }

  // Apple Music
  if (host === 'music.apple.com' && path.split('/').filter(Boolean).length >= 3) {
    return {
      url: fullUrl,
      platform: 'apple_music',
      siteName: 'Apple Music',
      title: 'Apple Music Track',
      embedUrl: `https://embed.music.apple.com${path}${parsed.search}`,
      frameable: true,
    };
  }

  // SoundCloud
  if (host.endsWith('soundcloud.com') && path.split('/').filter(Boolean).length >= 2) {
    return {
      url: fullUrl,
      platform: 'soundcloud',
      siteName: 'SoundCloud',
      title: 'SoundCloud Track',
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(fullUrl)}&color=%23f59e0b&auto_play=true`,
      frameable: true,
    };
  }

  // Audiomack
  if (host === 'audiomack.com') {
    const cleanPath = path.replace(/^\/+|\/+$/g, '');
    if (cleanPath.includes('/song/') || cleanPath.includes('/album/') || cleanPath.includes('/playlist/')) {
      const embedPath = cleanPath.replace(/\/(song|album|playlist)\//, '/$1/');
      return {
        url: fullUrl,
        platform: 'audiomack',
        siteName: 'Audiomack',
        title: 'Audiomack Track',
        embedUrl: `https://audiomack.com/embed/${embedPath}?background=1`,
        frameable: true,
      };
    }
  }

  // Twitch clips/channels
  if (host === 'twitch.tv' || host === 'clips.twitch.tv') {
    const parentHost = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
    const segs = path.split('/').filter(Boolean);
    if (host === 'clips.twitch.tv' && segs[0]) {
      return {
        url: fullUrl,
        platform: 'twitch',
        siteName: 'Twitch Clip',
        title: 'Twitch Clip',
        embedUrl: `https://clips.twitch.tv/embed?clip=${encodeURIComponent(segs[0])}&parent=${encodeURIComponent(parentHost)}&autoplay=true`,
        frameable: true,
      };
    }
    if (segs[0]) {
      return {
        url: fullUrl,
        platform: 'twitch',
        siteName: 'Twitch',
        title: `${segs[0]} on Twitch`,
        embedUrl: `https://player.twitch.tv/?channel=${encodeURIComponent(segs[0])}&parent=${encodeURIComponent(parentHost)}`,
        frameable: true,
      };
    }
  }

  // X / Twitter
  if (host === 'twitter.com' || host === 'x.com' || host === 'mobile.twitter.com') {
    const statusMatch = path.match(/\/status\/(\d+)/);
    if (statusMatch?.[1]) {
      return {
        url: fullUrl,
        platform: 'twitter',
        siteName: 'X',
        title: 'Post on X',
        embedUrl: `https://platform.twitter.com/embed/Tweet.html?id=${statusMatch[1]}&theme=dark`,
        frameable: true,
      };
    }
  }

  // Instagram Reel / Post embed
  if (host === 'instagram.com' || host === 'm.instagram.com') {
    const igMatch = path.match(/^\/(p|reel|tv)\/([a-zA-Z0-9_-]+)/);
    if (igMatch) {
      return {
        url: fullUrl,
        platform: 'instagram',
        siteName: 'Instagram',
        title: igMatch[1] === 'reel' ? 'Instagram Reel' : 'Instagram Post',
        embedUrl: `https://www.instagram.com/${igMatch[1]}/${igMatch[2]}/embed`,
        frameable: true,
      };
    }
  }

  // Reddit post embed
  if (host.endsWith('reddit.com') && path.includes('/comments/')) {
    const cleanEmbed = `https://www.redditmedia.com${path.replace(/\/+$/, '')}/?ref_source=embed&embed=true&theme=dark`;
    return {
      url: fullUrl,
      platform: 'reddit',
      siteName: 'Reddit',
      title: 'Reddit Thread',
      embedUrl: cleanEmbed,
      frameable: true,
    };
  }

  // Facebook video/watch embed
  if (host.endsWith('facebook.com') || host === 'fb.watch') {
    return {
      url: fullUrl,
      platform: 'facebook',
      siteName: 'Facebook',
      title: 'Facebook Video',
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(fullUrl)}&show_text=false`,
      frameable: true,
    };
  }

  return {
    url: fullUrl,
    platform: 'webpage',
    siteName: host,
    title: host,
    description: path && path !== '/' ? path : undefined,
    frameable: true,
  };
}

export async function enrichSecretLink(rawUrl: string): Promise<SecretLinkAttachment> {
  const base = classifySecretLink(rawUrl);
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return base;

    const res = await fetch(`/api/link-preview?url=${encodeURIComponent(base.url)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return base;
    const meta = (await res.json()) as {
      url?: string;
      title?: string;
      description?: string;
      siteName?: string;
      image?: string;
      videoUrl?: string;
      contentKind?: string;
      frameable?: boolean;
    };

    return {
      ...base,
      url: meta.url || base.url,
      title: meta.title && meta.title.trim() ? meta.title.trim() : base.title,
      description: meta.description?.trim() || base.description,
      siteName: meta.siteName?.trim() || base.siteName,
      image: meta.image || base.image,
      directMediaUrl:
        base.directMediaUrl ||
        (meta.contentKind === 'video' ? meta.videoUrl || meta.url : undefined) ||
        (meta.contentKind === 'audio' ? meta.url : undefined),
      platform:
        base.platform === 'webpage' && meta.contentKind === 'video' && meta.videoUrl
          ? 'direct_video'
          : base.platform === 'webpage' && meta.contentKind === 'audio'
            ? 'direct_audio'
            : base.platform === 'webpage' && meta.contentKind === 'image' && meta.image
              ? 'direct_image'
              : base.platform,
      frameable: typeof meta.frameable === 'boolean' ? meta.frameable : base.frameable,
    };
  } catch {
    return base;
  }
}

export function splitSecretMediaExtras(items: SecretMediaAttachment[]): {
  visualMedia: SecretMediaAttachment[];
  poll: SecretPollPayload | null;
  isSpoiler: boolean;
} {
  const visualMedia: SecretMediaAttachment[] = [];
  let poll: SecretPollPayload | null = null;
  let isSpoiler = false;

  for (const item of items) {
    if (item.kind === 'poll' && item.poll) {
      poll = item.poll;
    } else if (item.kind === 'meta') {
      if (item.spoiler) isSpoiler = true;
    } else {
      visualMedia.push(item);
    }
  }
  return { visualMedia, poll, isSpoiler };
}
