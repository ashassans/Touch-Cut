export interface CfEnv {
  PIXABAY_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

export interface CfPagesContext {
  request: Request;
  env: CfEnv;
}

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

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export async function cfHandlePixabayVideos(request: Request, env: CfEnv): Promise<Response> {
  const reqUrl = new URL(request.url);
  const query = (reqUrl.searchParams.get('q') || '').trim();
  const category = (reqUrl.searchParams.get('category') || 'all').trim() || 'all';
  const perPage = Math.min(24, Math.max(4, Number(reqUrl.searchParams.get('per_page') || '16') || 16));
  const apiKey = (env.PIXABAY_API_KEY || '').trim();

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
          return jsonResponse(
            {
              source: 'pixabay',
              totalHits: data.totalHits || hits.length,
              hits,
            },
            200,
            { 'cache-control': 'public, max-age=300' }
          );
        }
      }
    } catch {
      // Fall through to Wikimedia Commons if Pixabay request fails
    }
  }

  try {
    const wikiHits = await searchWikimediaStockVideos(query, category, perPage);
    return jsonResponse(
      {
        source: 'wikimedia-stock',
        totalHits: wikiHits.length,
        hits: wikiHits,
      },
      200,
      { 'cache-control': 'public, max-age=300' }
    );
  } catch {
    return jsonResponse(
      {
        source: 'wikimedia-stock',
        totalHits: 0,
        hits: [],
        error: 'Unable to fetch stock videos right now. Please try again.',
      },
      502
    );
  }
}

export async function cfHandlePixabayStream(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const reqUrl = new URL(request.url);
  const rawUrl = reqUrl.searchParams.get('url') || '';
  if (!rawUrl) {
    return jsonResponse({ error: 'Missing url parameter' }, 400);
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return jsonResponse({ error: 'Invalid url parameter' }, 400);
  }

  if (parsed.protocol !== 'https:' || !isAllowedMediaHost(parsed)) {
    return jsonResponse({ error: 'Host not permitted' }, 403);
  }

  try {
    const upstreamHeaders = new Headers({
      'User-Agent': 'TouchCutVideoEditor/1.0 (https://touchcut.app)',
    });
    const range = request.headers.get('range');
    if (range) {
      upstreamHeaders.set('Range', range);
    }

    const upstream = await fetch(parsed.toString(), {
      method: request.method,
      headers: upstreamHeaders,
    });

    const responseHeaders = new Headers();
    responseHeaders.set('Access-Control-Allow-Origin', '*');
    responseHeaders.set('Cache-Control', 'public, max-age=86400');
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const val = upstream.headers.get(name);
      if (val) responseHeaders.set(name, val);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return jsonResponse({ error: 'Failed to proxy media stream' }, 502);
  }
}

export async function cfHandleTranscribeCaptions(request: Request, env: CfEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, { allow: 'POST' });
  }

  let body: {
    audioBase64?: unknown;
    mimeType?: unknown;
    languageHint?: unknown;
    durationSec?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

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
    return jsonResponse({ error: 'Valid audio payload is required for transcription.' }, 400);
  }

  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(
      { error: 'GEMINI_API_KEY is not configured in Cloudflare Pages environment variables.' },
      500
    );
  }

  try {
    const audioPart = { inlineData: { mimeType, data: audioBase64 } };
    const langDirective =
      languageHint === 'bn'
        ? 'The spoken language is primarily Bengali (Bangla). Transcribe accurately in Bengali script.'
        : languageHint === 'en'
          ? 'The spoken language is English. Transcribe accurately.'
          : 'Detect the spoken language automatically (including English or Bengali) and transcribe verbatim.';

    const transcribeRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-transcribe:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                audioPart,
                {
                  text: `Transcribe all speech verbatim with natural punctuation. ${langDirective} If there is no speech, return an empty string.`,
                },
              ],
            },
          ],
        }),
      }
    );

    const transcribeJson = (await transcribeRes.json()) as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (!transcribeRes.ok) {
      throw new Error(transcribeJson.error?.message || `Transcription failed (${transcribeRes.status})`);
    }

    const transcript = (
      transcribeJson.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
    ).trim();
    if (!transcript) {
      return jsonResponse({ transcript: '', segments: [] });
    }

    const alignRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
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
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                segments: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      startTime: { type: 'NUMBER' },
                      endTime: { type: 'NUMBER' },
                      text: { type: 'STRING' },
                      words: {
                        type: 'ARRAY',
                        items: {
                          type: 'OBJECT',
                          properties: {
                            word: { type: 'STRING' },
                            start: { type: 'NUMBER' },
                            end: { type: 'NUMBER' },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
      }
    );

    const alignJson = (await alignRes.json()) as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (!alignRes.ok) {
      throw new Error(alignJson.error?.message || `Alignment failed (${alignRes.status})`);
    }

    const alignText =
      alignJson.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '{"segments":[]}';
    const parsed = JSON.parse(alignText.trim()) as {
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

    return jsonResponse({ transcript, segments });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Transcription request failed';
    return jsonResponse(
      {
        error:
          msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 'Gemini API authentication failed. Please check GEMINI_API_KEY in environment variables.'
            : msg,
      },
      502
    );
  }
}

const ALLOWED_TTS_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

export async function cfHandleNarrateTts(request: Request, env: CfEnv): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, { allow: 'POST' });
  }

  let body: {
    text?: unknown;
    voiceName?: unknown;
    style?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return jsonResponse({ error: 'Narration text is required.' }, 400);
  }
  if (text.length > 2500) {
    return jsonResponse({ error: 'Narration text must be 2500 characters or fewer.' }, 400);
  }

  const rawVoice = typeof body.voiceName === 'string' ? body.voiceName.trim() : 'Charon';
  const voiceName = ALLOWED_TTS_VOICES.has(rawVoice) ? rawVoice : 'Charon';
  const style =
    typeof body.style === 'string' && body.style.trim().length > 0
      ? body.style.trim().slice(0, 160)
      : 'Calm, authoritative documentary narrator';

  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(
      { error: 'GEMINI_API_KEY is not configured in Cloudflare Pages environment variables.' },
      500
    );
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: { style },
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
      }
    );

    const payload = (await res.json()) as {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string } }> } }>;
    };
    if (!res.ok) {
      throw new Error(payload.error?.message || `TTS request failed (${res.status})`);
    }

    const base64Audio = payload.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return jsonResponse({ error: 'No audio returned from AI Narrator.' }, 502);
    }

    return jsonResponse({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
      voiceName,
      style,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'TTS narration request failed';
    return jsonResponse(
      {
        error:
          msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 'Gemini API authentication failed. Please check GEMINI_API_KEY in environment variables.'
            : msg,
      },
      502
    );
  }
}
