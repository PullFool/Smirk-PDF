// Turns the Vite build into a runnable Windows app folder: NW.js + our files, nw.exe -> "Smirk PDF.exe".
// Used by the release workflow, and locally to check the package before tagging.
//   node scripts/package-win.mjs --nw <unzipped nwjs-vX-win-x64> --out <folder> [--version 1.2.3]
// Run `npm run build` first.
import { cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const APP = 'Smirk PDF';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values: args } = parseArgs({ options: { nw: { type: 'string' }, out: { type: 'string' }, version: { type: 'string' } } });
if (!args.nw || !args.out) throw new Error('usage: --nw <nwjs dir> --out <dir> [--version x.y.z]');
const nwDir = resolve(args.nw);
const out = resolve(args.out);
const nwExe = existsSync(join(nwDir, 'nw.exe')) ? 'nw.exe' : null;
if (!nwExe) throw new Error(`no nw.exe in ${nwDir}`);
if (!existsSync(join(root, 'dist', 'index.html'))) throw new Error('dist/ missing: run npm run build first');

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = (args.version || pkg.version).replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`bad version ${version}`);

rmSync(out, { recursive: true, force: true });
cpSync(nwDir, out, { recursive: true });
cpSync(join(root, 'dist'), join(out, 'dist'), { recursive: true });
cpSync(join(root, 'public', 'icon.png'), join(out, 'public', 'icon.png'));
cpSync(join(root, 'build', 'icon.ico'), join(out, 'public', 'icon.ico'));

// Keep "name" (pdfool): NW.js stores settings and saved signatures under
// %LOCALAPPDATA%\<name>, so a rename there would lose them.
const appPkg = { name: pkg.name, version, description: pkg.description, main: pkg.main, window: pkg.window };
writeFileSync(join(out, 'package.json'), JSON.stringify(appPkg, null, 2));

const exe = join(out, `${APP}.exe`);
renameSync(join(out, nwExe), exe);
const { rcedit } = await import('rcedit');
await rcedit(exe, {
  icon: join(out, 'public', 'icon.ico'),
  'file-version': version,
  'product-version': version,
  'version-string': { ProductName: APP, FileDescription: APP, CompanyName: 'PullFool', OriginalFilename: `${APP}.exe` },
});
console.log(`Packaged ${APP} ${version} -> ${out}`);
