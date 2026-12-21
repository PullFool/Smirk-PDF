// Builds the PDFs the e2e test opens:
//   sample.pdf  5 pages, page 4 landscape, known words to search for
//   broken.pdf  not a PDF at all, to check the error message
//   locked.pdf  password "1234" (made by locked.py, needs Python + pypdf)
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const A4 = [595.28, 841.89];

export async function makeSamples(dir) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const add = (size, lines) => {
    const page = pdf.addPage(size);
    let y = size[1] - 90;
    for (const [text, f = font, s = 16] of lines) {
      page.drawText(text, { x: 60, y, size: s, font: f, color: rgb(0.1, 0.1, 0.1) });
      y -= s * 1.8;
    }
    page.drawRectangle({ x: 40, y: 40, width: size[0] - 80, height: 30, color: rgb(0.88, 0.33, 0.24) });
    return page;
  };
  add(A4, [['Annual Report 2026', bold, 30], ['This sample has five pages.']]);
  add(A4, [['Page two', bold, 24], ['The budget for this year is on page three.']]);
  add(A4, [['Page three', bold, 24], ['Notes on the annual'], ['report and the budget plan.'], ['BUDGET TOTAL: 1,000']]);
  add([A4[1], A4[0]], [['Landscape page', bold, 28], ['This page is wider than it is tall.']]);
  add(A4, [['Last page', bold, 24]]);
  writeFileSync(join(dir, 'sample.pdf'), await pdf.save());
  writeFileSync(join(dir, 'broken.pdf'), 'this is not a pdf');
  execFileSync('python', [fileURLToPath(new URL('locked.py', import.meta.url)), join(dir, 'sample.pdf'), join(dir, 'locked.pdf')]);
}
