# PDFool

A PDF reader (and, in later phases, editor) for Windows. NW.js + React, with
[pdf.js](https://mozilla.github.io/pdf.js/) for drawing pages. Everything runs locally:
no network access, no accounts.

## What it does (phase 1: reader)

- Open a PDF from the toolbar (Ctrl+O), by dropping it on the window, from **Recent**,
  or from the command line / "Open with" (`PDFool.exe file.pdf`)
- Page thumbnails (F4), page number box, Home / End
- Zoom: in / out (Ctrl+= / Ctrl+-, Ctrl+mouse wheel), fit width (Ctrl+2),
  fit page (Ctrl+0), actual size (Ctrl+1)
- Find (Ctrl+F, Enter / Shift+Enter or F3 / Shift+F3): case-insensitive, also finds
  phrases that wrap onto the next line
- Select and copy text
- Print (Ctrl+P)
- Password-protected PDFs
- Close the file (Ctrl+W)

## Page tools (phase 2)

They act on the selected thumbnails (Ctrl+click adds, Shift+click selects a range,
Ctrl+A selects all, Esc clears), or on the current page when nothing is selected.

- Rotate left / right (turns the page itself, saved in the file)
- Delete (Delete key)
- Move: drag thumbnails
- Insert a blank page, or all pages of another PDF (merge)
- Extract pages to a new PDF, or split them into one PDF per page
- Undo / Redo (Ctrl+Z / Ctrl+Y), Save (Ctrl+S), Save As (Ctrl+Shift+S)
- Asks before closing or opening another file when there are unsaved changes

Saving rebuilds the file with [pdf-lib](https://pdf-lib.js.org/). The opened file is the
base, so its bookmarks, links, form fields and document info are kept; pages inserted
from other files are copied in. Password-protected PDFs can be read but not edited.

## Develop

```sh
npm install
npm start          # build, then run in NW.js
npm run dev        # UI only, in a browser at http://localhost:5175 (no file paths / Recent)
npm test           # unit tests (search, zoom, page edits, saving)
npm run build && node e2e/run.mjs <scratch-dir>   # end-to-end test of the real app
```

The e2e test drives NW.js through its chromedriver (the `nw` dev dependency is the SDK
build for that) and needs Python with `pypdf` to make the password-protected sample.
