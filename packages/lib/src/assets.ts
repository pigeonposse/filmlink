/**
 * Locates Filmlink's bundled files (PDF logos, the palette engine) whether the
 * library runs from source, from `dist/`, from node_modules or inside an app
 * bundle. Override with FILMLINK_ASSETS_DIR / FILMLINK_ENGINE_DIR.
 */
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const here = (() => {
  try { return dirname(fileURLToPath(import.meta.url)); } catch { return process.cwd(); }
})();

function firstExisting(candidates: (string | undefined)[], fallback: string): string {
  for (const c of candidates) if (c && existsSync(c)) return c;
  return fallback;
}

/** Absolute path of a bundled asset such as `logo-full.png`. */
export function assetPath(name: string): string {
  const cwd = process.cwd();
  return firstExisting([
    process.env.FILMLINK_ASSETS_DIR && join(process.env.FILMLINK_ASSETS_DIR, name),
    join(here, '../assets', name),
    join(here, '../../assets', name),
    join(cwd, 'assets', name),
    join(cwd, 'lib/assets', name),
    join(cwd, '../lib/assets', name),
    join(cwd, 'node_modules/filmlink/assets', name),
  ], join(here, '../assets', name));
}

/** Directory of the palette engine's core modules. */
export function paletteEngineDir(): string {
  const cwd = process.cwd(), rel = 'palette-engine/src/core';
  return firstExisting([
    process.env.FILMLINK_ENGINE_DIR,
    join(here, '..', rel),
    join(here, '../..', rel),
    join(cwd, rel),
    join(cwd, 'lib', rel),
    join(cwd, '../lib', rel),
    join(cwd, 'node_modules/filmlink', rel),
  ], join(here, '..', rel));
}
