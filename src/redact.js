// "Edit text", part two: really take the old words out of the page, not just cover them.
//
// A page's text is drawn by operators in its content stream: Tj / TJ / ' / " show a string
// of character codes at the current text position. We follow the drawing state (cm, q/Q,
// BT, Tm, Td, Tf, Tc, Tw, Tz, Ts ...) to know where each character lands. Characters whose
// middle falls inside a cover are swapped for a plain move of the same width (a number in
// a TJ array), so everything after them on the line stays exactly where it was.
//
// When we cannot be sure where characters land (unknown font widths, a font with a
// multi-byte encoding we do not read, text inside a form XObject, clipping text) we leave
// them alone: the cover still hides them, as before. Nothing else in the stream is touched,
// since only the byte ranges of the changed operators are replaced.
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFStream, decodePDFRawStream } from 'pdf-lib';
import { Font, FontNames, Encodings } from '@pdf-lib/standard-fonts';

// ---------- content stream tokens ----------

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));

/**
 * Splits a content stream (a latin1 string, one char per byte) into operations:
 * [{ op, args, start, end }], where start..end is the byte range of the operands + operator.
 */
export function parseContent(s) {
  const ops = [];
  let i = 0;
  let args = [];
  let argStart = -1;
  const n = s.length;
  const code = (k) => s.charCodeAt(k);

  const skipSpace = () => {
    while (i < n) {
      const c = code(i);
      if (WS.has(c)) i++;
      else if (c === 37) { while (i < n && code(i) !== 10 && code(i) !== 13) i++; } // % comment
      else break;
    }
  };

  const readLiteral = () => { // at '('
    i++;
    let depth = 1;
    let out = '';
    while (i < n) {
      const ch = s[i];
      if (ch === '\\') {
        const nx = s[i + 1];
        i += 2;
        const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
        if (nx in map) out += map[nx];
        else if (nx === '\r') { if (s[i] === '\n') i++; } // line continuation
        else if (nx === '\n') { /* line continuation */ }
        else if (nx >= '0' && nx <= '7') {
          let oct = nx;
          while (oct.length < 3 && s[i] >= '0' && s[i] <= '7') oct += s[i++];
          out += String.fromCharCode(parseInt(oct, 8) & 255);
        } else if (nx !== undefined) out += nx;
        continue;
      }
      if (ch === '(') depth++;
      else if (ch === ')' && --depth === 0) { i++; break; }
      out += ch;
      i++;
    }
    return { t: 'str', v: out };
  };

  const readHex = () => { // at '<' (not '<<')
    i++;
    let hex = '';
    while (i < n && s[i] !== '>') { if (/[0-9a-fA-F]/.test(s[i])) hex += s[i]; i++; }
    i++;
    if (hex.length % 2) hex += '0';
    let out = '';
    for (let k = 0; k < hex.length; k += 2) out += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16));
    return { t: 'str', v: out };
  };

  const readWord = () => {
    const from = i;
    while (i < n && !WS.has(code(i)) && !DELIM.has(code(i))) i++;
    return s.slice(from, i);
  };

  const readObject = () => {
    skipSpace();
    const ch = s[i];
    if (ch === '(') return readLiteral();
    if (ch === '<' && s[i + 1] === '<') {
      i += 2;
      const d = [];
      for (;;) {
        skipSpace();
        if (i >= n) break;
        if (s[i] === '>' && s[i + 1] === '>') { i += 2; break; }
        d.push(readObject());
      }
      return { t: 'dict', v: d };
    }
    if (ch === '<') return readHex();
    if (ch === '[') {
      i++;
      const arr = [];
      for (;;) {
        skipSpace();
        if (i >= n) break;
        if (s[i] === ']') { i++; break; }
        arr.push(readObject());
      }
      return { t: 'arr', v: arr };
    }
    if (ch === '/') { i++; return { t: 'name', v: readWord() }; }
    if (ch === ')' || ch === '>' || ch === ']' || ch === '{' || ch === '}') { i++; return { t: 'junk' }; }
    const w = readWord();
    if (w === '') { i++; return { t: 'junk' }; }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) return { t: 'num', v: parseFloat(w) };
    if (w === 'true' || w === 'false') return { t: 'bool', v: w === 'true' };
    if (w === 'null') return { t: 'null' };
    return { t: 'op', v: w };
  };

  for (;;) {
    skipSpace();
    if (i >= n) break;
    const from = i;
    const tok = readObject();
    if (tok.t === 'op') {
      ops.push({ op: tok.v, args, start: argStart >= 0 ? argStart : from, end: i });
      args = [];
      argStart = -1;
      if (tok.v === 'ID') { // inline image data: binary, up to "EI"
        const m = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
        m.lastIndex = i;
        const hit = m.exec(s);
        i = hit ? hit.index + 3 : n;
      }
    } else {
      if (argStart < 0) argStart = from;
      args.push(tok);
    }
  }
  return ops;
}

// ---------- fonts: how wide each character code is ----------

const STANDARD = {
  helvetica: FontNames.Helvetica, 'helvetica-bold': FontNames.HelveticaBold,
  'helvetica-oblique': FontNames.HelveticaOblique, 'helvetica-boldoblique': FontNames.HelveticaBoldOblique,
  arial: FontNames.Helvetica, 'arial-bold': FontNames.HelveticaBold, arialmt: FontNames.Helvetica,
  'arial-boldmt': FontNames.HelveticaBold, 'arial-italicmt': FontNames.HelveticaOblique, 'arial-bolditalicmt': FontNames.HelveticaBoldOblique,
  'times-roman': FontNames.TimesRoman, 'times-bold': FontNames.TimesRomanBold,
  'times-italic': FontNames.TimesRomanItalic, 'times-bolditalic': FontNames.TimesRomanBoldItalic,
  timesnewroman: FontNames.TimesRoman, timesnewromanpsmt: FontNames.TimesRoman,
  'timesnewroman,bold': FontNames.TimesRomanBold, 'timesnewromanps-boldmt': FontNames.TimesRomanBold,
  courier: FontNames.Courier, 'courier-bold': FontNames.CourierBold,
  'courier-oblique': FontNames.CourierOblique, 'courier-boldoblique': FontNames.CourierBoldOblique,
  couriernew: FontNames.Courier, couriernewpsmt: FontNames.Courier,
  symbol: FontNames.Symbol, zapfdingbats: FontNames.ZapfDingbats,
};

let winAnsiNames = null;
function codeNames(encodingName) {
  if (encodingName === 'Symbol' || encodingName === 'ZapfDingbats') {
    const enc = Encodings[encodingName];
    const out = [];
    for (const cp of enc.supportedCodePoints) { const { code, name } = enc.encodeUnicodeCodePoint(cp); out[code] = name; }
    return out;
  }
  if (!winAnsiNames) {
    winAnsiNames = [];
    const enc = Encodings.WinAnsi;
    for (const cp of enc.supportedCodePoints) { const { code, name } = enc.encodeUnicodeCodePoint(cp); winAnsiNames[code] ??= name; }
  }
  return winAnsiNames;
}

const num = (o) => (o instanceof PDFNumber ? o.asNumber() : undefined);

/**
 * Reads what we need of a font dictionary: { bytes: 1|2, width(code) -> glyph-space/1000 }
 * or null when we cannot be sure (then its text is left alone).
 */
export function fontInfo(dict, lookup) {
  if (!(dict instanceof PDFDict)) return null;
  const get = (d, k) => lookup(d.get(PDFName.of(k)));
  const subtype = get(dict, 'Subtype')?.asString?.();
  const descriptor = get(dict, 'FontDescriptor');
  const missing = descriptor instanceof PDFDict ? num(get(descriptor, 'MissingWidth')) ?? 0 : 0;

  if (subtype === '/Type0') {
    const enc = get(dict, 'Encoding');
    if (enc?.asString?.() !== '/Identity-H') return null; // other CMaps (and vertical text): not read
    const desc = get(dict, 'DescendantFonts');
    const cid = desc instanceof PDFArray ? lookup(desc.get(0)) : null;
    if (!(cid instanceof PDFDict)) return null;
    const dw = num(get(cid, 'DW')) ?? 1000;
    const widths = new Map();
    const w = get(cid, 'W');
    if (w instanceof PDFArray) {
      const a = w.asArray().map(lookup);
      for (let k = 0; k < a.length;) {
        const first = num(a[k]);
        if (a[k + 1] instanceof PDFArray) {
          a[k + 1].asArray().forEach((v, j) => widths.set(first + j, num(lookup(v))));
          k += 2;
        } else {
          const last = num(a[k + 1]), v = num(a[k + 2]);
          for (let c = first; c <= last && c - first < 65536; c++) widths.set(c, v);
          k += 3;
        }
      }
    }
    return { bytes: 2, width: (c) => (widths.get(c) ?? dw) / 1000 };
  }

  if (subtype === '/Type3') return null; // own glyph space (FontMatrix); rare in documents

  const widthsObj = get(dict, 'Widths');
  if (widthsObj instanceof PDFArray) {
    const first = num(get(dict, 'FirstChar')) ?? 0;
    const ws = widthsObj.asArray().map((v) => num(lookup(v)));
    return { bytes: 1, width: (c) => (ws[c - first] ?? missing) / 1000 };
  }

  // The 14 standard fonts may come without widths: use their published metrics.
  const base = get(dict, 'BaseFont')?.asString?.().slice(1).replace(/^[A-Z]{6}\+/, '').toLowerCase();
  const std = base && STANDARD[base];
  if (!std) return null;
  const metrics = Font.load(std);
  const names = codeNames(std === FontNames.Symbol || std === FontNames.ZapfDingbats ? std : 'WinAnsi').slice();
  const enc = get(dict, 'Encoding');
  const diffs = enc instanceof PDFDict ? get(enc, 'Differences') : null;
  if (diffs instanceof PDFArray) {
    let c = 0;
    for (const v of diffs.asArray().map(lookup)) {
      if (v instanceof PDFNumber) c = v.asNumber();
      else if (v instanceof PDFName) names[c++] = v.asString().slice(1);
    }
  }
  return { bytes: 1, width: (c) => (metrics.getWidthOfGlyph(names[c]) ?? 0) / 1000 };
}

// ---------- geometry ----------

const mul = (m, n) => [ // m × n, PDF row-vector matrices [a b c d e f]
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** True if point p is inside the convex polygon (corners in order, either direction). */
export function inside(poly, [px, py]) {
  let sign = 0;
  for (let k = 0; k < poly.length; k++) {
    const [ax, ay] = poly[k], [bx, by] = poly[(k + 1) % poly.length];
    const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (Math.abs(cross) < 1e-9) continue;
    const sg = Math.sign(cross);
    if (sign && sg !== sign) return false;
    sign = sg;
  }
  return true;
}

// ---------- the rewrite ----------

const hexStr = (codes) => '<' + codes.map((b) => b.toString(16).padStart(2, '0')).join('') + '>';
const fmt = (x) => (Math.round(x * 1000) / 1000).toString();

/**
 * Removes the characters under the given areas from a content stream.
 * @param content  latin1 string
 * @param areas    [[x,y]...] convex polygons in the page's user space
 * @param fontFor  (resourceName) -> fontInfo | null
 * @returns { content, removed } (content unchanged when nothing was removed)
 */
export function removeText(content, areas, fontFor) {
  const ops = parseContent(content);
  const edits = []; // { start, end, text }
  let removed = 0;

  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let tm = [1, 0, 0, 1, 0, 0], tlm = tm;
  let known = true; // false after text we could not measure, until the next line move
  const st = { font: null, size: 0, tc: 0, tw: 0, th: 1, tl: 0, rise: 0, render: 0 };

  const nextLine = (tx, ty) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; known = true; };

  /** Walks one string; returns the TJ pieces to write if any character was removed. */
  const show = (pieces) => {
    const f = st.font;
    const usable = f && known && st.size && st.render < 4;
    const out = [];
    let changed = false;
    for (const p of pieces) {
      if (p.t === 'num') {
        if (!usable) continue;
        tm = mul([1, 0, 0, 1, (-p.v / 1000) * st.size * st.th, 0], tm);
        out.push(p.v);
        continue;
      }
      if (p.t !== 'str') continue;
      if (!usable) { known = false; continue; }
      const bytes = [...p.v].map((ch) => ch.charCodeAt(0));
      for (let k = 0; k + f.bytes <= bytes.length; k += f.bytes) {
        const c = f.bytes === 2 ? (bytes[k] << 8) | bytes[k + 1] : bytes[k];
        const w0 = f.width(c);
        const adv = w0 * st.size + st.tc + (f.bytes === 1 && c === 32 ? st.tw : 0);
        const m = mul(tm, ctm);
        const mid = apply(m, (w0 * st.size * st.th) / 2, st.rise + st.size * 0.3);
        if (areas.some((a) => inside(a, mid))) {
          out.push(-(adv * 1000) / st.size);
          changed = true;
          removed++;
        } else {
          out.push(bytes.slice(k, k + f.bytes));
        }
        tm = mul([1, 0, 0, 1, adv * st.th, 0], tm);
      }
    }
    if (!changed) return null;
    // Join neighbouring codes into one string and neighbouring moves into one number.
    const merged = [];
    for (const x of out) {
      const last = merged[merged.length - 1];
      if (typeof x === 'number' && typeof last === 'number') merged[merged.length - 1] = last + x;
      else if (Array.isArray(x) && Array.isArray(last)) last.push(...x);
      else merged.push(Array.isArray(x) ? [...x] : x);
    }
    return '[' + merged.map((x) => (typeof x === 'number' ? fmt(x) : hexStr(x))).join(' ') + '] TJ';
  };

  for (const { op, args, start, end } of ops) {
    const a = args.map((t) => t.v);
    switch (op) {
      // The text settings (font, spacing ...) are part of the saved state too.
      case 'q': stack.push({ ctm, st: { ...st } }); break;
      case 'Q': if (stack.length) { const g = stack.pop(); ctm = g.ctm; Object.assign(st, g.st); } break;
      case 'cm': if (args.length === 6) ctm = mul(a, ctm); break;
      case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; known = true; break;
      case 'Tm': if (args.length === 6) { tm = tlm = a; known = true; } break;
      case 'Td': nextLine(a[0], a[1]); break;
      case 'TD': st.tl = -a[1]; nextLine(a[0], a[1]); break;
      case 'T*': nextLine(0, -st.tl); break;
      case 'TL': st.tl = a[0]; break;
      case 'Tc': st.tc = a[0]; break;
      case 'Tw': st.tw = a[0]; break;
      case 'Tz': st.th = a[0] / 100; break;
      case 'Ts': st.rise = a[0]; break;
      case 'Tr': st.render = a[0]; break;
      case 'Tf': st.font = fontFor(a[0]); st.size = a[1]; break;
      case 'Tj': {
        const r = show(args);
        if (r) edits.push({ start, end, text: r });
        break;
      }
      case 'TJ': {
        const r = show(args[0]?.t === 'arr' ? args[0].v : []);
        if (r) edits.push({ start, end, text: r });
        break;
      }
      case "'": {
        nextLine(0, -st.tl);
        const r = show(args);
        if (r) edits.push({ start, end, text: `T* ${r}` });
        break;
      }
      case '"': {
        st.tw = a[0]; st.tc = a[1];
        nextLine(0, -st.tl);
        const r = show(args.slice(2));
        if (r) edits.push({ start, end, text: `${fmt(a[0])} Tw ${fmt(a[1])} Tc T* ${r}` });
        break;
      }
      default: break;
    }
  }

  if (!edits.length) return { content, removed: 0 };
  let outText = '';
  let at = 0;
  for (const e of edits) { outText += content.slice(at, e.start) + e.text; at = e.end; }
  outText += content.slice(at);
  return { content: outText, removed };
}

/**
 * Takes the characters under the areas out of a pdf-lib page's own content.
 * @param areas convex polygons in the page's user space
 * @returns number of characters removed
 */
export function removeTextFromPage(page, areas) {
  if (!areas.length) return 0;
  const ctx = page.doc.context;
  const lookup = (o) => ctx.lookup(o);
  page.node.normalize();
  const contents = lookup(page.node.get(PDFName.of('Contents')));
  const streams = contents instanceof PDFArray ? contents.asArray().map(lookup) : [contents];
  if (!streams.length || streams.some((s) => !(s instanceof PDFStream))) return 0;
  let text = '';
  try {
    for (const s of streams) {
      const bytes = s instanceof PDFRawStream ? decodePDFRawStream(s).decode()
        : s.getUnencodedContents ? s.getUnencodedContents() : s.getContents();
      let chunk = '';
      for (let k = 0; k < bytes.length; k += 8192) chunk += String.fromCharCode(...bytes.subarray(k, k + 8192));
      text += chunk + '\n';
    }
  } catch {
    return 0; // a filter pdf-lib cannot decode: leave the page as it is (the cover still hides the words)
  }

  const fonts = lookup(page.node.Resources()?.get(PDFName.of('Font')));
  const cache = new Map();
  const fontFor = (name) => {
    if (!cache.has(name)) {
      let info = null;
      try { info = fonts instanceof PDFDict ? fontInfo(lookup(fonts.get(PDFName.of(name))), lookup) : null; } catch { info = null; }
      cache.set(name, info);
    }
    return cache.get(name);
  };

  const { content, removed } = removeText(text, areas, fontFor);
  if (!removed) return 0;
  const bytes = new Uint8Array(content.length);
  for (let k = 0; k < content.length; k++) bytes[k] = content.charCodeAt(k) & 255;
  // pdf-lib adds its own drawing to the end of the Contents array, so keep it an array.
  page.node.set(PDFName.of('Contents'), ctx.obj([ctx.register(ctx.flateStream(bytes))]));
  return removed;
}
