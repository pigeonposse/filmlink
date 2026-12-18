/**
 * podcast-source.ts — pull real context from an EXISTING podcast's URL.
 *
 * When the user pastes a link to their podcast, we fetch real data so the bible
 * is tuned to the show that already exists (its tone, its covered topics), not
 * invented from scratch:
 *
 *   • Apple Podcasts link → resolve to the show's RSS via the iTunes lookup API.
 *   • RSS/XML feed        → parse channel title/description + recent episodes.
 *   • Any other web page  → best-effort text extraction (meta + visible text).
 *
 * Everything is defensive: a URL that yields nothing just returns '' and
 * generation proceeds without it. Spotify links are JS-heavy and rarely usable —
 * the returned note tells the user to paste the RSS or an Apple link instead.
 */

const UA = 'filmlink.pigeonposse.com podcast-reader (contact: hello@filmlink.pigeonposse.com)';

async function fetchText(url: string, timeoutMs = 9000): Promise<{ body: string; contentType: string } | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) return null;
    return { body: await res.text(), contentType: res.headers.get('content-type') ?? '' };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Parse an RSS feed into a compact context string. */
function parseRss(xml: string): string {
  const channel = xml.split(/<item[\s>]/i)[0];
  const title = tag(channel, 'title');
  const desc  = tag(channel, 'description') || tag(channel, 'itunes:summary');
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const eps = items.slice(0, 12).map((it, i) => {
    const et = tag(it, 'title');
    const ed = (tag(it, 'description') || tag(it, 'itunes:summary')).slice(0, 220);
    return `  ${i + 1}. ${et}${ed ? ` — ${ed}` : ''}`;
  });
  return [
    title ? `EXISTING SHOW: ${title}` : '',
    desc  ? `DESCRIPTION: ${desc.slice(0, 600)}` : '',
    eps.length ? `RECENT EPISODES (avoid repeating these, match this tone):\n${eps.join('\n')}` : '',
  ].filter(Boolean).join('\n');
}

/** Resolve an Apple Podcasts URL to its RSS feed via the iTunes lookup API. */
async function appleToRss(url: string): Promise<string | null> {
  const m = url.match(/id(\d+)/);
  if (!m) return null;
  const lookup = await fetchText(`https://itunes.apple.com/lookup?id=${m[1]}&entity=podcast`);
  if (!lookup) return null;
  try {
    const data = JSON.parse(lookup.body) as { results?: { feedUrl?: string }[] };
    return data.results?.[0]?.feedUrl ?? null;
  } catch { return null; }
}

/** Strip an HTML page to a short text context (best effort). */
function htmlToContext(html: string): string {
  const metaDesc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1]
    ?? html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ?? '';
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
  return [
    title ? `PAGE: ${title}` : '',
    metaDesc ? `SUMMARY: ${metaDesc}` : '',
    body ? `CONTENT: ${body}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Fetch context about an existing podcast from its URL.
 * Returns '' if nothing usable could be retrieved.
 */
export async function fetchPodcastContext(rawUrl: string): Promise<string> {
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) return '';

  // Apple Podcasts → its RSS.
  let feedUrl = url;
  if (/podcasts\.apple\.com/i.test(url)) {
    const rss = await appleToRss(url);
    if (rss) feedUrl = rss;
  }
  // Spotify pages don't expose feed data without their API.
  if (/open\.spotify\.com/i.test(url)) {
    return 'NOTE: a Spotify link was provided but Spotify does not expose feed data publicly; paste the RSS feed or an Apple Podcasts link for richer context.';
  }

  const fetched = await fetchText(feedUrl);
  if (!fetched) return '';

  const looksXml = /xml|rss/i.test(fetched.contentType) || /<rss[\s>]|<feed[\s>]/i.test(fetched.body.slice(0, 400));
  const ctx = looksXml ? parseRss(fetched.body) : htmlToContext(fetched.body);
  return ctx.slice(0, 2500);
}
