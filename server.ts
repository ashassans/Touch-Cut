import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface CuratedStockClip {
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

const CURATED_STOCK_CLIPS: CuratedStockClip[] = [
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
];

function isAllowedPixabayHost(targetUrl: URL): boolean {
  const host = targetUrl.hostname.toLowerCase();
  return (
    host === 'pixabay.com' ||
    host.endsWith('.pixabay.com') ||
    host.endsWith('.vimeocdn.com') ||
    host === 'vimeocdn.com'
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'touch-cut' });
  });

  app.get('/api/pixabay/videos', async (req, res) => {
    const query = String(req.query.q || '').trim();
    const category = String(req.query.category || 'all').trim();
    const perPage = Math.min(24, Math.max(4, Number(req.query.per_page) || 16));
    const apiKey = (process.env.PIXABAY_API_KEY || '').trim();

    if (apiKey && apiKey !== 'MY_PIXABAY_API_KEY') {
      try {
        const params = new URLSearchParams({
          key: apiKey,
          q: query || 'cinematic',
          per_page: String(perPage),
          safesearch: 'true',
        });
        if (category && category !== 'all') {
          params.set('category', category);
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
                title: hit.tags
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
            return res.json({
              source: 'pixabay',
              totalHits: data.totalHits || hits.length,
              hits,
            });
          }
        }
      } catch (err) {
        console.warn('Pixabay API request failed, serving built-in stock catalog:', err);
      }
    }

    const qLower = query.toLowerCase();
    const filtered = CURATED_STOCK_CLIPS.filter((clip) => {
      const catMatch = category === 'all' || clip.category === category;
      if (!qLower) return catMatch;
      const textMatch =
        clip.title.toLowerCase().includes(qLower) ||
        clip.category.toLowerCase().includes(qLower) ||
        clip.tags.some((t) => t.includes(qLower));
      return catMatch && textMatch;
    });

    const results = (filtered.length > 0 ? filtered : CURATED_STOCK_CLIPS).slice(0, perPage).map((clip) => ({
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

    return res.json({
      source: 'pixabay-catalog',
      totalHits: results.length,
      hits: results,
    });
  });

  app.get('/api/pixabay/stream', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    if (!rawUrl) {
      return res.status(400).json({ error: 'Missing url parameter' });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid url parameter' });
    }

    if (parsed.protocol !== 'https:' || !isAllowedPixabayHost(parsed)) {
      return res.status(403).json({ error: 'Host not permitted' });
    }

    try {
      const headers: Record<string, string> = {};
      if (req.headers.range) {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(parsed.toString(), { headers });
      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=86400');

      const forwardHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
      for (const name of forwardHeaders) {
        const val = upstream.headers.get(name);
        if (val) res.setHeader(name, val);
      }

      if (!upstream.body) {
        return res.end();
      }

      const reader = upstream.body.getReader();
      const pump = async () => {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            res.end();
            break;
          }
          if (!res.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
      };
      await pump();
    } catch (err) {
      console.error('Pixabay stream proxy error:', err);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to proxy media stream' });
      } else {
        res.end();
      }
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*path}', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Touch Cut server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Touch Cut server:', err);
  process.exit(1);
});
