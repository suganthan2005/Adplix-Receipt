# Adplix Media · Receipt Studio

A local-first React + Vite receipt generator with optional private cloud history. Enter a customer, add services and prices, check the live A4 preview, and download a selectable-text PDF. Local use does not require an account.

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

- The start page shows your saved invoice and receipt history. Click **New Receipt** to open a fresh receipt. New receipts start with a blank service row and no customer or price data.
- Choose Receipt or Invoice, document number, date, and currency. The date is set to the current date in India each time **New Receipt** is clicked and remains editable.
- Receipt numbers advance when creating a new receipt: `184` → `185`; if you manually enter `500`, the next new receipt is `501`. Reopening an older document never moves the saved number counter backward. The number remains editable.
- Enter the customer organisation; phone and contact are optional.
- Add/remove services. Each row has an editable service field with the predefined suggestions, a manual price, and an optional amount paid. Blank paid means zero. Amount paid cannot exceed its price.
- Expand **Business & payment details** to change the sender or payment information. Every new document starts with ADPLIXMEDIA, SBI BANK, account `45591853212`, and IFSC `SBIN0012793`. All four payment fields are editable and can be cleared; customer fields start blank.
- **Download PDF** validates the current data, generates a fresh PDF, and saves a copy of its editable details in this browser. Invalid drafts and failed PDF generation are not added to history.
- **Saved invoices & receipts** appears on the start and create pages, grouped by issue month with the newest month and date first. Use **Open** to restore a document, edit it, and download it again. Downloading an opened document updates that saved entry; changing its issue date moves it to the corresponding month.
- History stays in this browser by default. Clearing browser data removes local copies. Older PDFs generated before history was added cannot be recovered automatically. Unsaved draft edits reset on reload. If saving fails, the PDF still downloads and the page explains that history could not be saved.

INR, USD, EUR, GBP, JPY (no decimals), and KWD (three decimals) are supported. Values are parsed into integer minor units and capped at JavaScript's safe integer limit. Unsupported precision is rejected rather than rounded. English/Latin document text and the supported currency symbols use locally bundled Poppins fonts; scripts not covered by Poppins require a font extension.

## Optional cloud history

1. Open **Connect cloud** on the browser containing the saved history. Enter the private owner code to connect. Connecting alone does not upload previous documents.
2. Choose **Upload … local documents** to copy pending browser entries into cloud history. Repeat on any other browser that has local-only entries. Once connected, new PDF downloads automatically sync their editable details. If a save conflicts, refresh before retrying. Browser copies are not deleted.
3. Use **Copy read-only link** to share access. Anyone with this link can view and download **all** synced documents, including future ones. Share it only with trusted people. The shared page doesn't open the editor or merge the viewer's local history.
4. **Disconnect** ends the owner session in this browser. It doesn't remove local copies or revoke shared links. To revoke a link, rotate `HISTORY_VIEW_KEY` and redeploy; rotating `HISTORY_OWNER_CODE` also invalidates existing owner sessions.

The Vite dev server runs the local editor only. Deploy `api/history.js` on Vercel with private Blob storage connected and two distinct, randomly generated URL-safe secrets of at least 32 characters: `HISTORY_OWNER_CODE` and `HISTORY_VIEW_KEY`. Keep all credentials server-side (no `VITE_` prefix). The owner session uses a secure HttpOnly cookie for up to 30 days. The shared link carries its key in the URL fragment, not the query string. The private archive stores JSON rather than PDF files, uses conditional writes, and is capped at 4,000,000 bytes. History requests emit `history.requests` and `history.duration_ms` by response status, without document details.

## Implementation

- `src/App.jsx` — labelled editor, validation, SVG preview, and download flow.
- `src/styles.css` — responsive workspace and locally served fonts.
- `src/lib/receipt.js` — exact money parsing, totals, validation, and amount-in-words.
- `src/lib/document.js` — Poppins-measured A4 pagination. The same positioned text/image/rectangle primitives produce both the SVG preview and jsPDF output; PDF text is not a screenshot.
- `src/lib/history.js` — validated browser storage for generated document snapshots and grouping by issue month. Re-downloads update the same document; saves preserve other tabs' existing records.
- `src/useCloudHistory.js` and `src/lib/cloudHistory.js` — connection state, sync requests and merging with local history. `src/components/SharedHistory.jsx` renders the read-only route.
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
