// Copies pdf.js's font data into public/pdfjs/ so Vite ships it with the app (it is not
// imported from code, pdf.js fetches it at runtime). Without it, PDFs that use the 14
// standard fonts without embedding them, or CJK text, render with wrong glyphs.
import { cpSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const out = join(root, 'public', 'pdfjs');
rmSync(out, { recursive: true, force: true });
for (const dir of ['cmaps', 'standard_fonts']) cpSync(join(src, dir), join(out, dir), { recursive: true });
console.log('pdf.js assets -> public/pdfjs');
