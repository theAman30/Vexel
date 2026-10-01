# QuoteForge

A private, no-backend quotation & invoice generator built for Aman Srivastava (individual freelancer).
Fill in client + project details once, and it produces a clean, print-ready Quotation, Invoice, or both — with auto-generated unique document numbers, a live preview, saved history, and a reusable business profile so you never retype your own details again.

It's a static site — HTML/CSS/JS only, no build step, no server. Everything (your profile, payment details, and saved documents) is stored **locally in your browser** via `localStorage`. Nothing is sent to any server.

## Features

- **Live side-by-side editor** — fill the form on the left, see the formatted document update instantly on the right.
- **Quotation / Invoice / Both** — toggle the document type; "Both" reproduces your old combined format (quotation followed by invoice) in one document.
- **Auto, unique document numbering** — `QUO-2026-014`, `INV-2026-014`, etc. Prefixes and the next number are configurable in your profile, so numbers never collide or repeat.
- **Real PDF download** — one click downloads an actual `.pdf` file (via a bundled PDF engine, no external service). Multi-page documents use content-aware pagination: page breaks always land between rows/sections, never through the middle of a table row or the header — and a "Both" document always starts the Invoice on a fresh page. A separate **Print** button is also available if you prefer your browser's native print-to-PDF dialog.
- **Draft / Sent / Paid status** — with a matching stamp watermark on the document itself, and reflected in History.
- **Optional Tax / GST %** per document — shows a Subtotal → Tax → Total breakdown automatically when set, and stays hidden when left at 0 so simple quotes stay clean.
- **Letterhead-style professional layout** — gradient header band with your logo, a metadata bar (date / due date / status), bordered client & project cards, striped cost tables, a payment-details box, and a signature line — closer to what an accounting tool like Zoho Invoice or QuickBooks would output than a plain Word doc.
- **Reusable business profile** — your name, title, contact info, logo, PAN/Tax ID, UPI/bank details, and numbering all live in one place and auto-fill every new document.
- **Dynamic sections** — add/remove deliverables, "client will provide" items, QA checklist points, timeline phases, and cost line items freely; totals recalculate automatically.
- **History** — every saved document is searchable by client, project, or doc number, with a status tag (Draft / Sent / Paid), and can be reopened, duplicated (for a repeat client), or deleted.
- **Backup & Restore** — since data lives only in your browser, you can export everything to a single `.json` file and restore it later or on another device.

## Hosting it on a private GitHub repo (GitHub Pages)

1. Create a new **private** repository on GitHub, e.g. `Vexel Technology`.
2. Push these files to it (root of the repo, or a `/docs` folder — either works, see step 3):
   ```bash
   git init
   git add .
   git commit -m "Initial commit: QuoteForge"
   git branch -M main
   git remote add origin https://github.com/<your-username>/quoteforge.git
   git push -u origin main
   ```
3. In the repo, go to **Settings → Pages**.
   - Under "Build and deployment", set **Source** to "Deploy from a branch".
   - Choose branch `main` and folder `/ (root)`, then **Save**.
4. GitHub gives you a URL like `https://<your-username>.github.io/quoteforge/`.
   - **Note:** GitHub Pages sites are publicly reachable by that URL even if the repo itself is private (this requires GitHub Pro/Team/Enterprise for genuinely private *Pages*; on a free plan, Pages from a private repo is still openly accessible to anyone with the link, though it won't be indexed or discoverable). If you want it truly access-restricted, either keep the repo private and only share the link with yourself, or run it locally instead (see below), or add a simple GitHub Pages access workflow if your plan supports it.
5. Open that URL, go to **My Business Profile**, and fill in your real payment details, phone number, and numbering preferences. Click **Save Profile**.
6. You're set — bookmark the URL (or add it to your phone's home screen) and start generating quotations.

### Running it fully offline / locally instead

No hosting needed at all — you can just open `index.html` directly in a browser, or serve the folder locally:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Your data still persists via the browser's local storage either way.

## File structure

```
quoteforge/
├── index.html      # app shell (editor, history, profile, backup views)
├── style.css        # all styling
├── app.js           # all logic — state, rendering, storage, PDF export
├── assets/
│   ├── logo.png      # your logo (used in-app and on generated documents)
│   ├── favicon.png
│   └── vendor/        # bundled PDF engine (jsPDF + html2canvas) — no CDN dependency
└── README.md
```

## Customizing

- **Change the default deliverables / QA checklist / timeline text**: edit the `DEFAULT_*` constants near the top of `app.js`.
- **Change the accent color or fonts**: edit the CSS variables at the top of `style.css` (`:root { ... }`).
- **Change your logo**: easiest via the in-app **My Business Profile → Logo** upload (stored in your browser); or replace `assets/logo.png` directly before deploying.

## A couple of honest limitations

- Data is per-browser. If you use QuoteForge on your laptop and your phone, they won't sync — export a backup from one and import it into the other if you need the same history in both places.
- Clearing your browser's site data (or using a private/incognito window) will wipe your local profile and history — export a backup periodically from **Backup & Restore**.
- **Download PDF** renders an exact snapshot of the on-screen document into a PDF (via bundled `html2canvas` + `jsPDF`, no external server involved). This guarantees the PDF looks pixel-identical to the preview, but the text in it isn't selectable/searchable the way a native word-processor PDF would be — for a client-facing quotation this is rarely an issue, but worth knowing. If you ever want a searchable PDF instead, use the **Print** button and choose "Save as PDF" from your browser's print dialog.
- The PDF engine only needs to load once per session — it's bundled locally in `assets/vendor/`, so PDF export keeps working even if you're offline after the page has loaded.
