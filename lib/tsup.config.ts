import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', providers: 'src/providers/runtime.ts' },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: true,
  treeshake: true,
  external: ['pdfkit', 'sharp', 'docx', 'mammoth', 'pdf-parse', 'pdfjs-dist'],
  loader: { '.json': 'json' },
});
