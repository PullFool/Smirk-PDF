// The sample PDFs the tour works on. Made on the fly, so the app ships no extra files
// and the tour never touches the user's own documents.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const A4 = [595.28, 841.89];
const INK = rgb(0.12, 0.13, 0.16);
const ACCENT = rgb(0.88, 0.33, 0.24);

async function build(pages) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const { title, lines, color = ACCENT } of pages) {
    const page = pdf.addPage(A4);
    page.drawRectangle({ x: 0, y: A4[1] - 18, width: A4[0], height: 18, color });
    page.drawText(title, { x: 60, y: A4[1] - 110, size: 30, font: bold, color: INK });
    let y = A4[1] - 160;
    for (const line of lines) {
      page.drawText(line, { x: 60, y, size: 14, font, color: INK });
      y -= 26;
    }
    // Grey bars stand in for body text.
    for (let i = 0; i < 9; i++) {
      page.drawRectangle({ x: 60, y: y - 30 - i * 22, width: 420 - (i % 3) * 70, height: 8, color: rgb(0.85, 0.86, 0.88) });
    }
  }
  return pdf.save();
}

export const demoDocument = () => build([
  { title: 'Quarterly Report', lines: ['Prepared for the team meeting.', 'Please review and sign on the last page.'] },
  { title: 'Sales', lines: ['Sales went up in every region this quarter.'] },
  { title: 'Draft notes', lines: ['This page is not needed any more.'] },
  { title: 'Sign-off', lines: ['Approved by:'] },
]);

export const demoAppendix = () => build([
  { title: 'Appendix A', lines: ['Pages from another PDF.'], color: rgb(0.2, 0.45, 0.8) },
  { title: 'Appendix B', lines: ['Merged into the report.'], color: rgb(0.2, 0.45, 0.8) },
]);
