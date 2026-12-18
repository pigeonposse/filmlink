/**
 * knowledge-retrieval.ts — REAL fact retrieval for the fact-checking annex.
 *
 * Unlike the rest of the platform (which reasons from the model's memory), this
 * module fetches LIVE data from open sources so the podcast bible's "verified
 * facts" are genuinely verifiable, with real URLs:
 *
 *   • Wikipedia — REST summary API (reliable, clean JSON, per-language).
 *   • SciELO    — open-access scientific search (best-effort; Wikipedia carries
 *                 the guarantee if SciELO returns nothing usable).
 *
 * Everything is defensive: a failed source never breaks generation, it just
 * contributes fewer facts.
 */

export interface RetrievedFact {
  source: 'Wikipedia' | 'SciELO';
  title: string;
  fact: string;   // a real extract/snippet
  url: string;
}

const UA = 'filmlink.pigeonposse.com fact-checker (contact: hello@filmlink.pigeonposse.com)';

async function fetchJson(url: string, timeoutMs = 8000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Wikipedia: search a topic, return real summaries with URLs. */
export async function fetchWikipedia(topic: string, lang = 'en', limit = 2): Promise<RetrievedFact[]> {
  const wl = /^(en|es|fr|de|it|pt)$/.test(lang) ? lang : 'en';
  const searchUrl =
    `https://${wl}.wikipedia.org/w/api.php?action=query&list=search&srsearch=` +
    `${encodeURIComponent(topic)}&format=json&srlimit=${limit}&origin=*`;
  const search = await fetchJson(searchUrl) as { query?: { search?: { title: string }[] } } | null;
  const titles = (search?.query?.search ?? []).map(s => s.title).slice(0, limit);

  const out: RetrievedFact[] = [];
  for (const title of titles) {
    const sum = await fetchJson(
      `https://${wl}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    ) as { title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } } | null;
    if (sum?.extract) {
      out.push({
        source: 'Wikipedia',
        title:  sum.title ?? title,
        fact:   sum.extract,
        url:    sum.content_urls?.desktop?.page ?? `https://${wl}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
      });
    }
  }
  return out;
}

/** SciELO: open-access scholarly search (best-effort). */
export async function fetchScielo(topic: string, limit = 2): Promise<RetrievedFact[]> {
  const url =
    `https://search.scielo.org/?q=${encodeURIComponent(topic)}&lang=en&count=${limit}&format=json&output=site`;
  const data = await fetchJson(url) as { documents?: Record<string, { titles?: string[]; url?: string; abstract?: string }> } | null;
  if (!data?.documents) return [];
  const out: RetrievedFact[] = [];
  for (const doc of Object.values(data.documents).slice(0, limit)) {
    const title = doc.titles?.[0];
    if (title) out.push({ source: 'SciELO', title, fact: doc.abstract ?? title, url: doc.url ?? 'https://scielo.org' });
  }
  return out;
}

/**
 * Retrieve verified facts for a list of topics across both sources.
 * De-duplicated by URL, capped so a bible doesn't balloon.
 */
export async function retrieveFacts(topics: string[], lang = 'en', maxTotal = 12): Promise<RetrievedFact[]> {
  const seen = new Set<string>();
  const out: RetrievedFact[] = [];
  for (const topic of topics.slice(0, 8)) {
    if (out.length >= maxTotal) break;
    const [wiki, scielo] = await Promise.all([
      fetchWikipedia(topic, lang, 2).catch(() => []),
      fetchScielo(topic, 1).catch(() => []),
    ]);
    for (const f of [...wiki, ...scielo]) {
      if (out.length >= maxTotal || seen.has(f.url)) continue;
      seen.add(f.url);
      out.push(f);
    }
  }
  return out;
}
