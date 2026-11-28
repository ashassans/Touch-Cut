import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_DOWNLOAD_BYTES = 60 * 1024 * 1024;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;

interface CachedSearchEntry {
  expiresAt: number;
  payload: StockSearchPayload;
}

interface StockVideoResult {
  id: number;
  kind: 'video';
  title: string;
  tags: string;
  duration: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  previewUrl: string;
  downloadUrl: string;
  author: string;
  pageUrl: string;
}

interface StockImageResult {
  id: number;
  kind: 'graphics' | 'photo';
  title: string;
  tags: string;
  width: number;
  height: number;
  thumbnailUrl: string;
  downloadUrl: string;
  author: string;
  pageUrl: string;
}

interface StockSearchPayload {
  query: string;
  type: 'all' | 'videos' | 'graphics' | 'photos';
  page: number;
  videos: StockVideoResult[];
  graphics: StockImageResult[];
  photos: StockImageResult[];
  totalVideos: number;
  totalGraphics: number;
  totalPhotos: number;
}

const searchCache = new Map<string, CachedSearchEntry>();

function getCachedSearch(key: string): StockSearchPayload | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return entry.payload;
}

function setCachedSearch(key: string, payload: StockSearchPayload): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    payload,
  });
}

function cleanTitleFromTags(tags: unknown, fallback: string): string {
  if (typeof tags !== 'string' || !tags.trim()) return fallback;
  const parts = tags
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 3);
  if (parts.length === 0) return fallback;
  return parts
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' · ');
}

function isPrivateOrBlockedIp(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(clean)) {
    const octets = clean.split('.').map(Number);
    if (
      octets[0] === 10 ||
      octets[0] === 127 ||
      octets[0] === 0 ||
      (octets[0] === 169 && octets[1] === 254) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168)
    ) {
      return true;
    }
  }
  if (net.isIPv6(clean)) {
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80') || clean === '::1') {
      return true;
    }
  }
  return false;
}

function isAllowedMediaHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (isPrivateOrBlockedIp(host)) return false;
  return (
    host === 'pixabay.com' ||
    host.endsWith('.pixabay.com') ||
    host === 'vimeocdn.com' ||
    host.endsWith('.vimeocdn.com') ||
    host === 'vimeo.com' ||
    host.endsWith('.vimeo.com')
  );
}

function validateAllowedMediaUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!isAllowedMediaHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchAllowlistedMediaWithRedirects(initialUrl: URL, maxRedirects = 3): Promise<globalThis.Response> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const upstream = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'TOUCH-CUT-Editor/1.0',
      },
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location');
      if (!location) {
        throw new Error('Upstream redirect missing location header.');
      }
      const nextRaw = new URL(location, currentUrl).toString();
      const nextParsed = validateAllowedMediaUrl(nextRaw);
      if (!nextParsed) {
        throw new Error('Blocked redirect to non-allowlisted host.');
      }
      currentUrl = nextParsed;
      continue;
    }

    return upstream;
  }
  throw new Error('Too many redirects while fetching stock media.');
}

async function fetchPixabayVideos(
  apiKey: string,
  query: string,
  page: number,
  perPage: number,
  orientation: 'all' | 'horizontal' | 'vertical'
): Promise<{items: StockVideoResult[]; total: number}> {
  const params = new URLSearchParams({
    key: apiKey,
    q: query,
    page: String(page),
    per_page: String(perPage),
    safesearch: 'true',
  });
  if (orientation !== 'all') {
    params.set('orientation', orientation);
  }

  const upstream = await fetch(`https://pixabay.com/api/videos/?${params.toString()}`);
  if (upstream.status === 429) {
    throw Object.assign(new Error('Pixabay rate limit reached. Please wait a moment and try again.'), {statusCode: 429});
  }
  if (!upstream.ok) {
    const body = await upstream.text().catch(() => '');
    throw Object.assign(new Error(`Pixabay video search failed (${upstream.status}): ${body.slice(0, 120)}`), {
      statusCode: upstream.status === 400 ? 400 : 502,
    });
  }

  const data = (await upstream.json()) as {
    totalHits?: number;
    hits?: Array<{
      id: number;
      tags?: string;
      duration?: number;
      user?: string;
      pageURL?: string;
      videos?: Record<string, {url?: string; width?: number; height?: number; thumbnail?: string}>;
    }>;
  };

  const items: StockVideoResult[] = [];
  for (const hit of data.hits ?? []) {
    const variants = hit.videos ?? {};
    const medium = variants.medium;
    const small = variants.small;
    const tiny = variants.tiny;
    const large = variants.large;
    const chosenDownload = medium?.url || small?.url || tiny?.url || large?.url || '';
    const chosenPreview = tiny?.url || small?.url || chosenDownload;
    const chosenThumb =
      small?.thumbnail || medium?.thumbnail || tiny?.thumbnail || large?.thumbnail || '';

    if (!chosenDownload || !validateAllowedMediaUrl(chosenDownload)) continue;

    items.push({
      id: hit.id,
      kind: 'video',
      title: cleanTitleFromTags(hit.tags, `Stock Video ${hit.id}`),
      tags: hit.tags ?? '',
      duration: Math.max(1, Number(hit.duration) || 5),
      width: Number(medium?.width || small?.width || 1280),
      height: Number(medium?.height || small?.height || 720),
      thumbnailUrl: chosenThumb,
      previewUrl: validateAllowedMediaUrl(chosenPreview) ? chosenPreview : chosenDownload,
      downloadUrl: chosenDownload,
      author: hit.user || 'Pixabay',
      pageUrl: hit.pageURL || 'https://pixabay.com',
    });
  }

  return {
    items,
    total: Number(data.totalHits) || items.length,
  };
}

async function fetchPixabayImages(
  apiKey: string,
  query: string,
  imageType: 'illustration' | 'photo',
  page: number,
  perPage: number,
  orientation: 'all' | 'horizontal' | 'vertical'
): Promise<{items: StockImageResult[]; total: number}> {
  const params = new URLSearchParams({
    key: apiKey,
    q: query,
    image_type: imageType,
    page: String(page),
    per_page: String(perPage),
    safesearch: 'true',
  });
  if (orientation !== 'all') {
    params.set('orientation', orientation);
  }

  const upstream = await fetch(`https://pixabay.com/api/?${params.toString()}`);
  if (upstream.status === 429) {
    throw Object.assign(new Error('Pixabay rate limit reached. Please wait a moment and try again.'), {statusCode: 429});
  }
  if (!upstream.ok) {
    const body = await upstream.text().catch(() => '');
    throw Object.assign(new Error(`Pixabay image search failed (${upstream.status}): ${body.slice(0, 120)}`), {
      statusCode: upstream.status === 400 ? 400 : 502,
    });
  }

  const data = (await upstream.json()) as {
    totalHits?: number;
    hits?: Array<{
      id: number;
      tags?: string;
      imageWidth?: number;
      imageHeight?: number;
      previewURL?: string;
      webformatURL?: string;
      largeImageURL?: string;
      user?: string;
      pageURL?: string;
    }>;
  };

  const kind: 'graphics' | 'photo' = imageType === 'illustration' ? 'graphics' : 'photo';
  const items: StockImageResult[] = [];
  for (const hit of data.hits ?? []) {
    const downloadUrl = hit.largeImageURL || hit.webformatURL || hit.previewURL || '';
    const thumbnailUrl = hit.webformatURL || hit.previewURL || downloadUrl;
    if (!downloadUrl || !validateAllowedMediaUrl(downloadUrl)) continue;

    items.push({
      id: hit.id,
      kind,
      title: cleanTitleFromTags(hit.tags, kind === 'graphics' ? `Graphic ${hit.id}` : `Photo ${hit.id}`),
      tags: hit.tags ?? '',
      width: Number(hit.imageWidth) || 1280,
      height: Number(hit.imageHeight) || 720,
      thumbnailUrl: validateAllowedMediaUrl(thumbnailUrl) ? thumbnailUrl : downloadUrl,
      downloadUrl,
      author: hit.user || 'Pixabay',
      pageUrl: hit.pageURL || 'https://pixabay.com',
    });
  }

  return {
    items,
    total: Number(data.totalHits) || items.length,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/stock/search', async (req: Request, res: Response) => {
    const apiKey = process.env.PIXABAY_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_PIXABAY_API_KEY') {
      res.status(503).json({
        error: 'PIXABAY_NOT_CONFIGURED',
        message: 'Pixabay API key is not configured on the server.',
      });
      return;
    }

    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const query = rawQuery || 'cinematic';
    const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
    const type: StockSearchPayload['type'] =
      rawType === 'videos' || rawType === 'graphics' || rawType === 'photos' ? rawType : 'all';
    const rawOrientation = typeof req.query.orientation === 'string' ? req.query.orientation : 'all';
    const orientation: 'all' | 'horizontal' | 'vertical' =
      rawOrientation === 'horizontal' || rawOrientation === 'vertical' ? rawOrientation : 'all';
    const page = Math.min(20, Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1));
    const defaultPerPage = type === 'all' ? 8 : 14;
    const perPage = Math.min(30, Math.max(3, Number.parseInt(String(req.query.per_page ?? defaultPerPage), 10) || defaultPerPage));

    const cacheKey = `${type}:${orientation}:${page}:${perPage}:${query.toLowerCase()}`;
    const cached = getCachedSearch(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      let videosRes: {items: StockVideoResult[]; total: number} = {items: [], total: 0};
      let graphicsRes: {items: StockImageResult[]; total: number} = {items: [], total: 0};
      let photosRes: {items: StockImageResult[]; total: number} = {items: [], total: 0};

      if (type === 'all') {
        const [v, g, p] = await Promise.all([
          fetchPixabayVideos(apiKey, query, page, perPage, orientation),
          fetchPixabayImages(apiKey, query, 'illustration', page, perPage, orientation),
          fetchPixabayImages(apiKey, query, 'photo', page, perPage, orientation),
        ]);
        videosRes = v;
        graphicsRes = g;
        photosRes = p;
      } else if (type === 'videos') {
        videosRes = await fetchPixabayVideos(apiKey, query, page, perPage, orientation);
      } else if (type === 'graphics') {
        graphicsRes = await fetchPixabayImages(apiKey, query, 'illustration', page, perPage, orientation);
      } else if (type === 'photos') {
        photosRes = await fetchPixabayImages(apiKey, query, 'photo', page, perPage, orientation);
      }

      const payload: StockSearchPayload = {
        query,
        type,
        page,
        videos: videosRes.items,
        graphics: graphicsRes.items,
        photos: photosRes.items,
        totalVideos: videosRes.total,
        totalGraphics: graphicsRes.total,
        totalPhotos: photosRes.total,
      };

      setCachedSearch(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as {statusCode: number}).statusCode) || 502
          : 502;
      const message = err instanceof Error ? err.message : 'Stock search failed.';
      res.status(statusCode).json({error: 'STOCK_SEARCH_FAILED', message});
    }
  });

  app.get('/api/stock/download', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const parsedUrl = validateAllowedMediaUrl(rawUrl);
    if (!parsedUrl) {
      res.status(400).json({error: 'INVALID_MEDIA_URL', message: 'Media URL is invalid or not allowed.'});
      return;
    }

    try {
      const upstream = await fetchAllowlistedMediaWithRedirects(parsedUrl);
      if (!upstream.ok) {
        res.status(502).json({
          error: 'MEDIA_FETCH_FAILED',
          message: `Failed to fetch stock media (${upstream.status}).`,
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const isMediaMime =
        contentType.startsWith('video/') ||
        contentType.startsWith('image/') ||
        contentType === 'application/octet-stream';
      if (!isMediaMime) {
        res.status(415).json({error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Upstream did not return a valid media file.'});
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MAX_DOWNLOAD_BYTES) {
        await upstream.body?.cancel();
        res.status(413).json({error: 'MEDIA_TOO_LARGE', message: 'Stock media exceeds maximum allowed size.'});
        return;
      }

      const chunks: Buffer[] = [];
      let receivedBytes = 0;
      if (upstream.body) {
        const reader = upstream.body.getReader();
        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          if (value) {
            receivedBytes += value.byteLength;
            if (receivedBytes > MAX_DOWNLOAD_BYTES) {
              await reader.cancel();
              res.status(413).json({error: 'MEDIA_TOO_LARGE', message: 'Stock media exceeds maximum allowed size.'});
              return;
            }
            chunks.push(Buffer.from(value));
          }
        }
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(Buffer.concat(chunks));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to proxy stock media.';
      res.status(502).json({error: 'MEDIA_PROXY_ERROR', message});
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server: httpServer,
        },
        allowedHosts: true,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`TOUCH CUT server running at http://${HOST}:${PORT}`);
  });
}

void startServer();
