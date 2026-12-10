import type { StockVideoHit } from '../types/editor';

export interface CuratedStockEntry {
  id: string;
  title: string;
  tags: string[];
  category: string;
  duration: number;
  width: number;
  height: number;
  sceneId: string;
  palette: [string, string, string];
  user: string;
}

export const CURATED_STOCK_CATALOG: CuratedStockEntry[] = [
  {
    id: 'px-101',
    title: 'Golden Hour Ocean Swell',
    tags: ['ocean', 'waves', 'sunset', 'water', 'nature', 'sea'],
    category: 'nature',
    duration: 8,
    width: 1920,
    height: 1080,
    sceneId: 'ocean-sunset',
    palette: ['#0E2439', '#E07A5F', '#F2CC8F'],
    user: 'Pixabay Studio',
  },
  {
    id: 'px-102',
    title: 'Tokyo Neon Rain Drive',
    tags: ['city', 'neon', 'night', 'cyber', 'urban', 'traffic'],
    category: 'places',
    duration: 7,
    width: 1080,
    height: 1920,
    sceneId: 'neon-city',
    palette: ['#0A0E1A', '#00E5D1', '#FF3B7F'],
    user: 'Kaito Visuals',
  },
  {
    id: 'px-103',
    title: 'Alpine Ridge Morning Mist',
    tags: ['mountain', 'forest', 'nature', 'drone', 'travel', 'mist'],
    category: 'nature',
    duration: 9,
    width: 1920,
    height: 1080,
    sceneId: 'alpine-mist',
    palette: ['#1B2A32', '#4F6D7A', '#DCE6EA'],
    user: 'Nordic Reel',
  },
  {
    id: 'px-104',
    title: 'Liquid Silk Gradient Motion',
    tags: ['abstract', 'background', 'motion', 'silk', 'minimal'],
    category: 'backgrounds',
    duration: 6,
    width: 1080,
    height: 1920,
    sceneId: 'liquid-silk',
    palette: ['#111827', '#00C4CC', '#38BDF8'],
    user: 'Forma Motion',
  },
  {
    id: 'px-105',
    title: 'Deep Cosmos Starfield Drift',
    tags: ['space', 'stars', 'nebula', 'night', 'cosmos', 'science'],
    category: 'science',
    duration: 10,
    width: 1920,
    height: 1080,
    sceneId: 'cosmos-drift',
    palette: ['#05070E', '#1E3A5F', '#7DD3FC'],
    user: 'Orbital Lens',
  },
  {
    id: 'px-106',
    title: 'Emerald Forest Sunbeams',
    tags: ['forest', 'trees', 'nature', 'green', 'sunlight', 'travel'],
    category: 'nature',
    duration: 8,
    width: 1920,
    height: 1080,
    sceneId: 'forest-rays',
    palette: ['#0D261C', '#2D6A4F', '#D8F3DC'],
    user: 'Wildframe',
  },
  {
    id: 'px-107',
    title: 'Warm Studio Kinetic Rings',
    tags: ['abstract', 'minimal', 'studio', 'fashion', 'geometric'],
    category: 'backgrounds',
    duration: 6,
    width: 1080,
    height: 1920,
    sceneId: 'kinetic-rings',
    palette: ['#1C1917', '#D97706', '#FDE68A'],
    user: 'Atelier Loop',
  },
  {
    id: 'px-108',
    title: 'Metropolis Skyline Dusk',
    tags: ['city', 'skyline', 'architecture', 'sunset', 'urban', 'travel'],
    category: 'buildings',
    duration: 7,
    width: 1920,
    height: 1080,
    sceneId: 'city-dusk',
    palette: ['#181826', '#6366F1', '#FB7185'],
    user: 'Metro Aerial',
  },
  {
    id: 'px-109',
    title: 'Pulse Equalizer Spectrum',
    tags: ['music', 'audio', 'beat', 'party', 'abstract', 'fitness'],
    category: 'music',
    duration: 8,
    width: 1080,
    height: 1920,
    sceneId: 'audio-pulse',
    palette: ['#0B0F17', '#00E5D1', '#10B981'],
    user: 'Soundcraft',
  },
  {
    id: 'px-110',
    title: 'Desert Dunes Wind Ripple',
    tags: ['desert', 'sand', 'nature', 'travel', 'warm', 'minimal'],
    category: 'travel',
    duration: 8,
    width: 1920,
    height: 1080,
    sceneId: 'desert-dunes',
    palette: ['#2C1810', '#C26D3D', '#F3D5B5'],
    user: 'Sahara Cuts',
  },
  {
    id: 'px-111',
    title: 'Studio Portrait Rim Light',
    tags: ['people', 'portrait', 'silhouette', 'creator', 'speaker', 'interview'],
    category: 'people',
    duration: 7,
    width: 1920,
    height: 1080,
    sceneId: 'studio-portrait',
    palette: ['#121826', '#19D3E0', '#F59E0B'],
    user: 'Stage Frame',
  },
  {
    id: 'px-112',
    title: 'Stage Spotlight Silhouette',
    tags: ['people', 'stage', 'speaker', 'talk', 'spotlight', 'performance'],
    category: 'people',
    duration: 8,
    width: 1080,
    height: 1920,
    sceneId: 'studio-portrait',
    palette: ['#181226', '#EC4899', '#38BDF8'],
    user: 'Stage Frame',
  },
];

/**
 * Safely parses a Fetch JSON response without throwing raw HTML syntax errors
 * (e.g. `Unexpected token '<', "<!doctype "... is not valid JSON`) when an
 * upstream proxy or SPA fallback returns an HTML document.
 */
export async function safeParseJsonResponse<T>(res: Response): Promise<T | null> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let raw = '';
  try {
    raw = await res.text();
  } catch {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('<')) {
    return null;
  }
  if (contentType && !contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return null;
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

export function searchCuratedStockCatalog(
  query: string,
  category: string,
  perPage = 12
): StockVideoHit[] {
  const qLower = query.trim().toLowerCase();
  const catLower = category.trim().toLowerCase() || 'all';

  const catOnly = CURATED_STOCK_CATALOG.filter(
    (clip) => catLower === 'all' || clip.category === catLower
  );

  const queryMatches = CURATED_STOCK_CATALOG.filter((clip) => {
    const catMatch = catLower === 'all' || clip.category === catLower;
    if (!qLower) return catMatch;
    const textMatch =
      clip.title.toLowerCase().includes(qLower) ||
      clip.category.toLowerCase().includes(qLower) ||
      clip.tags.some((t) => t.includes(qLower));
    return catMatch && textMatch;
  });

  const chosen =
    queryMatches.length > 0
      ? queryMatches
      : catOnly.length > 0
        ? catOnly
        : CURATED_STOCK_CATALOG;

  return chosen.slice(0, perPage).map((clip) => ({
    id: clip.id,
    title: clip.title,
    tags: clip.tags,
    duration: clip.duration,
    width: clip.width,
    height: clip.height,
    kind: 'procedural' as const,
    sceneId: clip.sceneId,
    palette: clip.palette,
    user: clip.user,
  }));
}
