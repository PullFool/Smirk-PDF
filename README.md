# Smirk PDF

A PDF reader (and, in later phases, editor) for Windows. NW.js + React, with
[pdf.js](https://mozilla.github.io/pdf.js/) for drawing pages. Everything runs locally:
no network access, no accounts.

## What it does (phase 1: reader)

- Open a PDF from the toolbar (Ctrl+O), by dropping it on the window, from **Recent**,
  or from the command line / "Open with" (`Smirk PDF.exe file.pdf`)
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
from other files are copied in.

**Save a copy as…** (toolbar, next to Save) writes the document with its changes to another
file but keeps the open one as it is: same name, and still unsaved if it was. Save As
(Ctrl+Shift+S) instead continues work in the new file.

Password-protected PDFs can be edited too. Saving keeps the password the file was opened
with (as both its open and its owner password, AES-256), so only people who know it can
open the saved file; any separate owner password and printing/copying limits of the
original are not kept. Pages extracted from, or merged in from, a protected file keep its
password. Unlocking and locking use `@cantoo/pdf-lib`, a pdf-lib fork that can encrypt;
everything else still goes through pdf-lib.

## Annotate (phase 3)

The pen button shows the annotation tools:

- Text: click on the page and type (Enter or click away to finish, Shift+Enter for a new line)
  in any font installed in Windows, with bold, italic and underline
- Edit text: click a line that is already in the PDF and type new words, in the same size,
  colour and (as close as Windows has) font. A warning says so while you edit: the result
  may not match the original exactly. On Save the old characters are taken out of the
  page; where Smirk PDF cannot do that safely (unusual fonts, text inside embedded forms) they
  stay in the file under a cover in the paper's colour, so check before sharing secrets
- Today's date, already typed in
- Signature: draw one, or use a picture of one (the white paper can be made see-through);
  the last ten are remembered
- Picture: a logo or photo (PNG, JPEG, ...); photos stay JPEG so the file stays small
- Highlight, freehand drawing, box, arrow, with a choice of colour, text size and line width

Click a mark to select it, drag to move it, drag the corner of a signature or picture to resize it,
double-click text to change it, Delete to remove it, Esc to go back to selecting. All of
it can be undone.

On Save the marks are drawn into the pages, so any PDF reader shows and prints them, but
they cannot be edited as marks afterwards (in Smirk PDF or elsewhere). If the chosen font has
no ₱, ñ or other character, that text falls back to Arial.

## Tutorial

On the first start a short animated tour plays over a sample PDF (it never touches your
files). The **?** button replays it. After an update, only the chapters for new features
play, as "What's new": each chapter in `src/tour/chapters.js` says which version brought
its feature (`since`), so add a chapter with each new feature.

## Default PDF app

The installer adds Smirk PDF to "Open with" for .pdf. On the first start after the tour,
the installed app asks once whether to make it the default; "Make it default…" opens
Windows' Default apps page (Windows does not let apps set this themselves). The dev build
and the portable zip are not registered, so they never ask.

## Updates

The installed app checks GitHub (`releases/latest/download/latest.json`) 3 seconds after it
starts and every 6 hours. When a newer release is there it shows a card; **Install and
restart** first offers to save unsaved changes, downloads the installer, checks it, runs it
silently and quits; the installer starts the new version, which then plays What's new.
The dev build and the portable zip never update themselves.

Trust: the release workflow signs `latest.json` with `UPDATE_SIGNING_KEY` (Ed25519, PKCS#8,
base64) and uploads it with `latest.json.sig`. The app accepts it only if it verifies against
`UPDATE_PUBLIC_KEY` in `src/update.js`, and installs the download only if its size and SHA-256
match the signed values. This needs the repository to stay **public** (a private repo's
release files cannot be downloaded without a login).

The private key is kept outside the repo; add it as the repository secret
`UPDATE_SIGNING_KEY` (Settings > Secrets and variables > Actions). Tagged releases fail
without it. If the key is ever lost, a new key pair means changing `UPDATE_PUBLIC_KEY`, and
apps installed before that must be updated by hand once.

## Name and logo

The app is called Smirk PDF (it began as "PDFool"). The internal package name and storage
keys stay `pdfool`, because NW.js keeps settings and saved signatures under that name;
changing it would lose them. The logo's original is `build/logo-source.png`; `public/icon.png`
(window), `build/icon.ico` (installer) and `src/assets-logo.png` (start screen) are made
from it with transparent corners.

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
