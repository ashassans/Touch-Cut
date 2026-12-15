export function isAllowedMediaHost(targetUrl: URL): boolean {
  const host = targetUrl.hostname.toLowerCase();
  return (
    host === 'pixabay.com' ||
    host.endsWith('.pixabay.com') ||
    host.endsWith('.vimeocdn.com') ||
    host === 'vimeocdn.com' ||
    host === 'upload.wikimedia.org' ||
    host === 'thumb.wikimedia.org'
  );
}

export interface StockVideoResultItem {
  id: string;
  title: string;
  tags: string[];
  duration: number;
  width: number;
  height: number;
  kind: 'video';
  streamUrl: string;
  thumbnailUrl: string;
  user: string;
}

const WIKI_CATEGORY_QUERIES: Record<string, string> = {
  all: 'ocean waves OR mountain timelapse OR forest sunlight',
  nature: 'waterfall OR forest OR ocean waves OR mountain landscape',
  places: 'city timelapse OR skyline OR street night',
  backgrounds: 'abstract motion OR kinetic loop',
  people: 'portrait OR dancer OR street musician OR speaker',
  science: 'nebula OR galaxy OR cosmos space',
  music: 'stage lights OR concert neon',
  buildings: 'architecture OR skyline timelapse',
  travel: 'desert dunes OR coastal road',
};

const WIKI_NOISE_RE = /\b(musicbank|kbs|sbs|mbc|mri|ultrasound|endoscopy|short-axis|three-chamber|fancam)\b/i;

export async function searchWikimediaStockVideos(
  query: string,
  category: string,
  perPage: number
): Promise<StockVideoResultItem[]> {
  const cleanQuery = query.trim();
  const baseSearch = cleanQuery
    ? cleanQuery.split(/\s+/).length === 1 && cleanQuery.toLowerCase() === 'nature'
      ? 'nature landscape OR waterfall OR forest'
      : cleanQuery
    : WIKI_CATEGORY_QUERIES[category] || WIKI_CATEGORY_QUERIES.all;

  const gsrsearch = `filetype:video ${baseSearch}`;
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch,
    gsrlimit: String(Math.min(36, Math.max(18, perPage * 2))),
    prop: 'videoinfo',
    viprop: 'url|mime|size|derivatives|user',
    viurlwidth: '480',
    format: 'json',
  });

  const upstream = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
    headers: {
      'User-Agent': 'TouchCutVideoEditor/1.0 (https://touchcut.app)',
      Accept: 'application/json',
    },
  });
  if (!upstream.ok) return [];

  const data = (await upstream.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          index?: number;
          title?: string;
          videoinfo?: Array<{
            duration?: number;
            width?: number;
            height?: number;
            thumburl?: string;
            user?: string;
            derivatives?: Array<{
              src?: string;
              type?: string;
              width?: number;
              height?: number;
            }>;
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages || {}).sort(
    (a, b) => (a.index ?? 999) - (b.index ?? 999)
  );

  const hits: StockVideoResultItem[] = [];
  for (const page of pages) {
    const rawTitle = (page.title || '').replace(/^File:/i, '');
    if (!rawTitle || WIKI_NOISE_RE.test(rawTitle)) continue;

    const vi = page.videoinfo?.[0];
    if (!vi) continue;
    const dur = Number(vi.duration || 0);
    if (!Number.isFinite(dur) || dur < 2 || dur > 65) continue;

    const webmDerivs = (vi.derivatives || [])
      .filter(
        (d) =>
          Boolean(d.src) &&
          (d.type || '').toLowerCase().includes('webm') &&
          (d.width || 0) >= 400 &&
          (d.width || 0) <= 1280
      )
      .sort((a, b) => (b.width || 0) - (a.width || 0));

    const best = webmDerivs[0];
    if (!best?.src) continue;

    const prettyTitle = rawTitle
      .replace(/\.(webm|ogv|ogg|mp4|mov)$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 56);

    hits.push({
      id: `wiki-${page.pageid}`,
      title: prettyTitle || `Stock Video ${page.pageid}`,
      tags: cleanQuery ? [cleanQuery.toLowerCase()] : [category],
      duration: Number(dur.toFixed(2)),
      width: best.width || vi.width || 854,
      height: best.height || vi.height || 480,
      kind: 'video',
      streamUrl: `/api/pixabay/stream?url=${encodeURIComponent(best.src)}`,
      thumbnailUrl: vi.thumburl
        ? `/api/pixabay/stream?url=${encodeURIComponent(vi.thumburl)}`
        : '',
      user: vi.user || 'Wikimedia Commons',
    });

    if (hits.length >= perPage) break;
  }

  return hits;
}

export async function handleSearchPixabayVideos(
  query: string,
  category: string,
  perPage: number
): Promise<{ status: number; body: Record<string, unknown> }> {
  const cleanQuery = query.trim();
  const cleanCategory = category.trim() || 'all';
  const clampedPerPage = Math.min(24, Math.max(4, Number(perPage) || 16));
  const apiKey = (process.env.PIXABAY_API_KEY || '').trim();

  if (apiKey && apiKey !== 'MY_PIXABAY_API_KEY') {
    try {
      const params = new URLSearchParams({
        key: apiKey,
        q: cleanQuery || 'cinematic',
        per_page: String(clampedPerPage),
        safesearch: 'true',
      });
      if (cleanCategory && cleanCategory !== 'all') {
        params.set('category', cleanCategory);
      }

      const upstream = await fetch(`https://pixabay.com/api/videos/?${params.toString()}`);
      if (upstream.ok) {
        const data = (await upstream.json()) as {
          totalHits?: number;
          hits?: Array<{
            id: number;
            tags: string;
            duration: number;
            user: string;
            videos: {
              large?: { url: string; width: number; height: number; thumbnail?: string };
              medium?: { url: string; width: number; height: number; thumbnail?: string };
              small?: { url: string; width: number; height: number; thumbnail?: string };
            };
          }>;
        };

        const hits = (data.hits || [])
          .map((hit) => {
            const best = hit.videos?.medium || hit.videos?.small || hit.videos?.large;
            if (!best?.url) return null;
            const thumbUrl = best.thumbnail || hit.videos?.small?.thumbnail || '';
            return {
              id: `pixabay-${hit.id}`,
              title:
                hit.tags
                  .split(',')
                  .slice(0, 3)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                  .join(' · ') || `Stock Clip ${hit.id}`,
              tags: hit.tags.split(',').map((s) => s.trim()).filter(Boolean),
              duration: Math.max(2, Number(hit.duration) || 6),
              width: best.width || 1280,
              height: best.height || 720,
              kind: 'video' as const,
              streamUrl: `/api/pixabay/stream?url=${encodeURIComponent(best.url)}`,
              thumbnailUrl: thumbUrl
                ? `/api/pixabay/stream?url=${encodeURIComponent(thumbUrl)}`
                : '',
              user: hit.user || 'Pixabay Creator',
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

        if (hits.length > 0) {
          return {
            status: 200,
            body: {
              source: 'pixabay',
              totalHits: data.totalHits || hits.length,
              hits,
            },
          };
        }
      }
    } catch (err) {
      console.warn('Pixabay API request failed, falling back to Wikimedia Commons:', err);
    }
  }

  try {
    const wikiHits = await searchWikimediaStockVideos(cleanQuery, cleanCategory, clampedPerPage);
    return {
      status: 200,
      body: {
        source: 'wikimedia-stock',
        totalHits: wikiHits.length,
        hits: wikiHits,
      },
    };
  } catch (err) {
    console.warn('Wikimedia stock search failed:', err);
    return {
      status: 502,
      body: {
        source: 'wikimedia-stock',
        totalHits: 0,
        hits: [],
        error: 'Unable to fetch stock videos right now. Please try again.',
      },
    };
  }
}
