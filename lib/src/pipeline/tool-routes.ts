/**
 * tool-routes.ts — which generation route belongs to which paid tool.
 *
 * The route a paid job runs on used to be taken from the browser (`_route`), then
 * stored, then called with the internal secret attached. That let a buyer:
 *   • point the server's own fetch at another host (e.g. "@evil.com/x" after
 *     "http://127.0.0.1:3000") and receive the internal token, which unlocks every
 *     generation route for free; and
 *   • pay for a cheap tool but run an expensive one.
 * The route is now derived from the TOOL, on the server, from this table. Nothing
 * the browser sends can change where a paid job goes.
 */

export const TOOL_ROUTES: Readonly<Record<string, string>> = {
  adapt:          '/api/adapt-to-screenplay',
  audiobook:      '/api/audiobook',
  bible:          '/api/improve',
  collage:        '/api/collage',
  complete:       '/api/generate/novel',
  diagnosis:      '/api/analyze',
  docuproject:    '/api/documentary',
  ebook:          '/api/ebook',
  filmdossier:    '/api/film-dossier',
  filmdossierpro: '/api/film-dossier-pro',
  finishscript:   '/api/complete-screenplay',
  illuarticle:    '/api/illustrate-article',
  illupoems:      '/api/illustrate-poems',
  illunovel:      '/api/generate/illustrated',
  launch:         '/api/book-launch',
  moodboard:      '/api/moodboard',
  palette:        '/api/palette',
  podcast:        '/api/podcast',
  poetry:         '/api/analyze-poems',
  prodplanner:    '/api/production-plan',
  prompt:         '/api/generate/novel',
  proofread:      '/api/proofread',
  screenplay:     '/api/analyze-screenplay',
  sequel:         '/api/sequel',
  storyboard:     '/api/storyboard',
  threeacts:      '/api/generate/novel',
  tvseries:       '/api/tv-series',
  worldbible:     '/api/worldbuilding',
};

/** The generation route for a tool, or null if the tool is unknown. */
export function routeForTool(tool: string): string | null {
  return Object.prototype.hasOwnProperty.call(TOOL_ROUTES, tool) ? TOOL_ROUTES[tool] : null;
}

/**
 * Build the absolute URL for an internal call and prove it still points at our own
 * origin — a second line of defence behind routeForTool().
 */
export function internalUrl(base: string, route: string): string {
  const url = new URL(route, base);
  if (url.origin !== new URL(base).origin || !url.pathname.startsWith('/api/')) {
    throw new Error('Refusing to call a route outside this server');
  }
  return url.toString();
}
