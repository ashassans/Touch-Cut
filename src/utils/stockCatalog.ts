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
