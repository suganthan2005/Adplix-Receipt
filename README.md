# Adplix Media · Receipt Studio

A local-first React + Vite receipt generator. Enter a customer, add services and prices, check the live A4 preview, and download a selectable-text PDF. No account is needed to create a local document or download a shared one.

## Run

Requires Node.js 20.19+ and npm.

```sh
npm ci
npm run dev
```

Vite prints the local URL. To use a specific port:

```sh
npm run dev -- --port 5184 --strictPort
```

## Use

- Click **New Receipt** to open a fresh receipt. New receipts start with a blank service row and no customer or price data.
- Choose Receipt or Invoice, document number, date, and currency. The date is set to the current date in India each time **New Receipt** is clicked and remains editable.
- Receipt numbers advance when creating a new receipt, taking account of the current number, saved numbers and the browser counter. The number remains editable.
- Enter the customer organisation; phone and contact are optional.
- Add/remove services. Each row has an editable service field with the predefined suggestions, a manual price, and an optional amount paid. Blank paid means zero. Amount paid cannot exceed its price.
- Expand **Business & payment details** to change the sender or payment information. Every new document starts with ADPLIXMEDIA, SBI BANK, account `45591853212`, and IFSC `SBIN0012793`. All four payment fields are editable and can be cleared; customer fields start blank.
- **Download PDF** in the editor validates the current data, generates a PDF, and saves a snapshot in this browser. Downloading the same draft again updates that entry. Invalid drafts and failed PDF generation are not added to history.
- **Recents** appears on the start and create pages, grouped by issue month with the newest dates first. Each row has one **Download** button. It generates the PDF from the saved snapshot without changing the list, the open draft, or the document counter.
- History stays in this browser by default. Clearing browser data removes local copies. Older PDFs generated before history was added cannot be recovered automatically. Unsaved draft edits reset on reload. If saving fails, the PDF still downloads and the page explains that history could not be saved.

INR, USD, EUR, GBP, JPY (no decimals), and KWD (three decimals) are supported. Values are parsed into integer minor units and capped at JavaScript's safe integer limit. Unsupported precision is rejected rather than rounded. English/Latin document text and the supported currency symbols use locally bundled Poppins fonts; scripts not covered by Poppins require a font extension.

## Recents and storage

The main page combines this browser's documents with the online archive. `/?history=1` displays only the archive, without opening the editor, reading local history or sending credentials. Existing links still work and their old fragments are removed. **Anyone can view and download all documents in the online archive, including customer and payment details.** Visiting the site or using **Download** in Recents never uploads anything.

The Vite dev server runs the local editor only. Deploy `api/history.js` on Vercel with private Blob storage connected. Reads need no view key. Writes require a separate publishing session established through the API, not through Recents. Without one, editor downloads are local only. An authorized session syncs new editor downloads, not older local documents. Sessions from the former private archive do not enable public uploads.

Keep `HISTORY_OWNER_CODE` server-side and outside the repository (at least 32 random base64url characters). Never bundle it in the app or put it in a URL. The session uses a secure HttpOnly cookie for up to 30 days. The archive stores JSON rather than PDF files, uses conditional writes, and is capped at 4,000,000 bytes. History requests emit `history.requests` and `history.duration_ms` by response status, without document details.

## Implementation

- `src/App.jsx` — labelled editor, validation, SVG preview, and download flow.
- `src/styles.css` — responsive workspace and locally served fonts.
- `src/lib/receipt.js` — exact money parsing, totals, validation, and amount-in-words.
- `src/lib/document.js` — Poppins-measured A4 pagination. The same positioned text/image/rectangle primitives produce both the SVG preview and jsPDF output; PDF text is not a screenshot.
- `src/lib/history.js` — validated browser storage for generated document snapshots and grouping by issue month. Saves preserve other tabs' existing records.
- `src/useCloudHistory.js` and `src/lib/cloudHistory.js` — archive requests and merging with local history. `src/components/DocumentHistory.jsx` renders Recents on the main page and on the read-only `src/components/SharedHistory.jsx` route.
- `public/assets/adplix-logo.png` — logo cropped from the supplied reference, without its customer/banking information.
- `public/assets/Poppins-LICENSE.txt` — bundled font licence.

Long customer names, services, and payment details wrap and continue onto additional pages. Blank optional payment fields are omitted. The reference's colours, logo, large title, red bands, two-column details, service table, and thank-you footer are retained. Both the preview and PDF show the total amount, amount paid, and balance due; the amount in words describes the balance due. Invalid draft amounts show a dash until corrected.

Every receipt and invoice includes a **Click here to pay** button beside the payment details, including in the downloaded PDF. It uses the standard HTTPS address `https://adplix-receipt.vercel.app/?pay=1`, because PDF viewers such as PDF.js discard direct `upi://` links. Keep this public payment page available for previously shared PDFs. The page offers an **Open UPI app** button and a locally generated QR code; both use `ADPLIXMEDIA` as the UPI payee name and keep the payment address `azhiq2004-2@oksbi`. The page displays the recipient as ADPLIXMEDIA and omits the UPI ID field and copy button. Customers enter the invoice balance in their UPI app; the page does not process payments or confirm payment status. Opening a UPI app still requires a compatible app on the device; the QR option remains available. Bank details remain independently editable. PDFs generated with the old direct UPI link need to be downloaded again or have their link repaired.

## Checks

```sh
node --test tests/cloud.test.js  # Isolated access and empty-store tests, no live storage
npm test          # Currency/validation + real PDF extraction and page bounds
npm run test:e2e  # Chromium editor, validation, mobile, download and recovery
npm run build
npm audit
```

If Chromium is not installed for Playwright, run `npx playwright install chromium`. Browser checks use a dedicated local Vite server on port 5185. Test screenshots and failure traces are written to ignored `test-results/`.

`pdfjs-dist` is a test-only dependency pinned to a Node 20-compatible release; it is not shipped in the application. The production app uses jsPDF 4.2.1+.
