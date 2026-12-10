import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

let serverAiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!serverAiClient) {
    serverAiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return serverAiClient;
}

// speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
let serverTtsClient: GoogleGenAI | null = null;
function getGeminiTtsClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!serverTtsClient) {
    serverTtsClient = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return serverTtsClient;
}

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

function isAllowedMediaHost(targetUrl: URL): boolean {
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

interface StockVideoResultItem {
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

async function searchWikimediaStockVideos(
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
    viprop: 'url|mime|size|derivatives|thumburl|user',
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'touch-cut' });
  });

  app.post('/api/captions/transcribe', async (req, res) => {
    const body = (req.body || {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      languageHint?: unknown;
      durationSec?: unknown;
    };

    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.startsWith('audio/')
        ? body.mimeType
        : 'audio/wav';
    const languageHint = typeof body.languageHint === 'string' ? body.languageHint : 'auto';
    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) && body.durationSec > 0
        ? body.durationSec
        : 30;

    if (!audioBase64 || audioBase64.length < 32) {
      return res.status(400).json({ error: 'Valid audio payload is required for transcription.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable AI Auto Captions.',
      });
    }

    try {
      const audioPart = {
        inlineData: {
          mimeType,
          data: audioBase64,
        },
      };

      const langDirective =
        languageHint === 'bn'
          ? 'The spoken language is primarily Bengali (Bangla). Transcribe accurately in Bengali script.'
          : languageHint === 'en'
            ? 'The spoken language is English. Transcribe accurately.'
            : 'Detect the spoken language automatically (including English or Bengali) and transcribe verbatim.';

      const transcribeResp = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            audioPart,
            {
              text: `Transcribe all speech verbatim with natural punctuation. ${langDirective} If there is no speech, return an empty string.`,
            },
          ],
        },
      });

      const transcript = (transcribeResp.text || '').trim();
      if (!transcript) {
        return res.json({ transcript: '', segments: [] });
      }

      const alignResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            audioPart,
            {
              text:
                `Align this verbatim transcript onto the ${durationSec.toFixed(2)}s audio clip as concise subtitle segments (max 6 words per segment).\n` +
                `For each segment, provide startTime and endTime in seconds (within 0..${durationSec.toFixed(2)}), the segment text, and per-word start/end timestamps relative to segment startTime (0 .. endTime-startTime).\n` +
                `Transcript:\n${transcript}`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    startTime: { type: Type.NUMBER },
                    endTime: { type: Type.NUMBER },
                    text: { type: Type.STRING },
                    words: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          word: { type: Type.STRING },
                          start: { type: Type.NUMBER },
                          end: { type: Type.NUMBER },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((alignResp.text || '{"segments":[]}').trim()) as {
        segments?: Array<{
          startTime?: number;
          endTime?: number;
          text?: string;
          words?: Array<{ word?: string; start?: number; end?: number }>;
        }>;
      };

      const segments = (parsed.segments || [])
        .map((seg) => {
          const text = String(seg.text || '').trim();
          if (!text) return null;
          const startTime = Math.max(0, Math.min(durationSec - 0.25, Number(seg.startTime) || 0));
          const endTime = Math.max(
            startTime + 0.35,
            Math.min(durationSec, Number(seg.endTime) || startTime + 1.5)
          );
          const cueDur = endTime - startTime;
          const words = (seg.words || [])
            .map((w) => ({
              word: String(w.word || '').trim(),
              start: Math.max(0, Math.min(cueDur, Number(w.start) || 0)),
              end: Math.max(0.05, Math.min(cueDur, Number(w.end) || cueDur)),
            }))
            .filter((w) => w.word.length > 0);
          return {
            startTime: Number(startTime.toFixed(3)),
            endTime: Number(endTime.toFixed(3)),
            text,
            words,
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);

      return res.json({ transcript, segments });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Transcription request failed';
      console.error('Auto captions error:', err);
      return res.status(502).json({
        error: msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
          ? 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.'
          : msg,
      });
    }
  });

  const ALLOWED_TTS_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

  app.post('/api/tts/narrate', async (req, res) => {
    const body = (req.body || {}) as {
      text?: unknown;
      voiceName?: unknown;
      style?: unknown;
    };

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      return res.status(400).json({ error: 'Narration text is required.' });
    }
    if (text.length > 2500) {
      return res.status(400).json({ error: 'Narration text must be 2500 characters or fewer.' });
    }

    const rawVoice = typeof body.voiceName === 'string' ? body.voiceName.trim() : 'Charon';
    const voiceName = ALLOWED_TTS_VOICES.has(rawVoice) ? rawVoice : 'Charon';
    const style =
      typeof body.style === 'string' && body.style.trim().length > 0
        ? body.style.trim().slice(0, 160)
        : 'Calm, authoritative documentary narrator';

    const ttsAi = getGeminiTtsClient();
    if (!ttsAi) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable AI Narrator.',
      });
    }

    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: 'No audio returned from AI Narrator.' });
      }

      return res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        voiceName,
        style,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'TTS narration request failed';
      console.error('AI Narrator TTS error:', err);
      return res.status(502).json({
        error:
          msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.'
            : msg,
      });
    }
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

    try {
      const wikiHits = await searchWikimediaStockVideos(query, category, perPage);
      if (wikiHits.length > 0) {
        return res.json({
          source: 'wikimedia-stock',
          totalHits: wikiHits.length,
          hits: wikiHits,
        });
      }
    } catch (err) {
      console.warn('Wikimedia stock search failed, serving built-in catalog:', err);
    }

    const qLower = query.toLowerCase();
    const catFiltered = CURATED_STOCK_CLIPS.filter(
      (clip) => category === 'all' || clip.category === category
    );
    const filtered = CURATED_STOCK_CLIPS.filter((clip) => {
      const catMatch = category === 'all' || clip.category === category;
      if (!qLower) return catMatch;
      const textMatch =
        clip.title.toLowerCase().includes(qLower) ||
        clip.category.toLowerCase().includes(qLower) ||
        clip.tags.some((t) => t.includes(qLower));
      return catMatch && textMatch;
    });

    const chosen =
      filtered.length > 0
        ? filtered
        : catFiltered.length > 0
          ? catFiltered
          : CURATED_STOCK_CLIPS;

    const results = chosen.slice(0, perPage).map((clip) => ({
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

    if (parsed.protocol !== 'https:' || !isAllowedMediaHost(parsed)) {
      return res.status(403).json({ error: 'Host not permitted' });
    }

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'TouchCutVideoEditor/1.0 (https://touchcut.app)',
      };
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

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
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
