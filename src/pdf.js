// pdf.js setup: worker and font data come from our own files, never the network.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'pdfjs-dist/web/pdf_viewer.css'; // text layer styles (selection, search highlights)

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjs };

/** Loads a PDF from its bytes. pdf.js takes ownership of the buffer it is given, so pass a copy. */
export function loadPdf(bytes, password) {
  return pdfjs.getDocument({
    data: bytes.slice(),
    password,
    cMapUrl: './pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: './pdfjs/standard_fonts/',
    isEvalSupported: false,
  });
}

export const PasswordResponses = pdfjs.PasswordResponses;
