// The fonts installed in Windows, grouped into families with their bold / italic files,
// for text added to pages. Windows lists each font file in the registry as
// "Name Style (TrueType)" -> file. Pure, so it can be tested anywhere.

const STYLES = [
  [/\s+bold\s+(italic|oblique)$/i, 'boldItalic'],
  [/\s+(italic|oblique)$/i, 'italic'],
  [/\s+bold$/i, 'bold'],
  [/\s+regular$/i, 'regular'],
];

/**
 * @param entries   [[registry name, file], ...] from both HKLM and HKCU
 * @param fontsDir  folder for entries given without a path (C:\Windows\Fonts)
 * @param join      path join
 * @returns [{ family, files: { regular, bold?, italic?, boldItalic? } }] sorted by family
 */
export function parseFontList(entries, fontsDir, join) {
  const families = new Map();
  for (const [rawName, rawFile] of entries) {
    const file = String(rawFile).trim();
    // Only single TrueType / OpenType files can go into a PDF here (not collections or bitmaps).
    if (!/\.(ttf|otf)$/i.test(file)) continue;
    let name = String(rawName).replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!name || name.includes(' & ')) continue;
    let style = 'regular';
    for (const [re, s] of STYLES) {
      if (re.test(name)) { style = s; name = name.replace(re, '').trim(); break; }
    }
    const path = /^[a-z]:[\\/]|^\\\\/i.test(file) ? file : join(fontsDir, file);
    if (!families.has(name)) families.set(name, {});
    const f = families.get(name);
    f[style] ??= path;
  }
  return [...families]
    .filter(([, files]) => files.regular)
    .map(([family, files]) => ({ family, files }))
    .sort((a, b) => a.family.localeCompare(b.family));
}

/** The file for a family in a style, or null when that family has no such file. */
export function fontFile(list, family, bold, italic) {
  const f = list.find((x) => x.family === family)?.files;
  if (!f) return null;
  return (bold && italic ? f.boldItalic : bold ? f.bold : italic ? f.italic : f.regular) ?? null;
}

/**
 * The OS/2 fsType says the maker does not allow putting the font in documents: "restricted"
 * (bit 1) with neither of the looser "print & preview" / "editable" bits. Takes the raw
 * number, or fontkit's { noEmbedding, viewOnly, editable } flags.
 */
export function embeddingRestricted(fsType) {
  if (typeof fsType === 'number') return (fsType & 0x000e) === 0x0002;
  return !!fsType?.noEmbedding && !fsType.viewOnly && !fsType.editable;
}
