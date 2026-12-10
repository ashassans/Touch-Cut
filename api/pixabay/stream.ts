export const config = {
  runtime: 'edge',
};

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

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'content-type': 'application/json' },
    });
  }

  const reqUrl = new URL(request.url);
  const rawUrl = reqUrl.searchParams.get('url') || '';
  if (!rawUrl) {
    return new Response(JSON.stringify({ error: 'Missing url parameter' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid url parameter' }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    });
  }

  if (parsed.protocol !== 'https:' || !isAllowedMediaHost(parsed)) {
    return new Response(JSON.stringify({ error: 'Host not permitted' }), {
      status: 403,
      headers: { 'content-type': 'application/json' },
    });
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
    return new Response(JSON.stringify({ error: 'Failed to proxy media stream' }), {
      status: 502,
      headers: { 'content-type': 'application/json' },
    });
  }
}
