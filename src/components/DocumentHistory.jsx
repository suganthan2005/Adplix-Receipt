import { useState } from "react";
import { FileText } from "lucide-react";
import { downloadPDF, generateReceipt } from "../lib/document.js";
import { calculateTotals, formatMoney } from "../lib/receipt.js";
import { groupDocumentsByMonth } from "../lib/history.js";

const monthFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default function DocumentHistory({ documents, error, loading }) {
  const [downloading, setDownloading] = useState(null);
  const [downloadError, setDownloadError] = useState("");

  async function download({ id, receipt }) {
    setDownloading(id);
    setDownloadError("");
    try {
      downloadPDF(await generateReceipt(receipt));
    } catch {
      setDownloadError("The PDF could not be downloaded. Please try again.");
    } finally {
      setDownloading(null);
    }
  }

  return (
    <section
      className="document-history"
      id="document-history"
      aria-labelledby="history-heading"
    >
      <h2 id="history-heading" className="history-heading">Recents</h2>
      {error && <p className="history-error" role="status">{error}</p>}
      {downloadError && <p className="history-error" role="alert">{downloadError}</p>}
      {!documents.length && !error && (
        <p className="history-empty" role="status">
          {loading ? "Loading…" : "No recent documents yet."}
        </p>
      )}
      {groupDocumentsByMonth(documents).map(({ month, documents: entries }) => (
        <section
          className="history-month"
          key={month}
          aria-labelledby={`month-${month}`}
        >
          <h3 id={`month-${month}`}>
            {monthFormat.format(new Date(`${month}-01T00:00:00Z`))}
          </h3>
          <ul className="history-list">
            {entries.map((entry) => {
              const { receipt } = entry;
              const totals = calculateTotals(receipt);
              const type = receipt.documentType === "INVOICE" ? "Invoice" : "Receipt";
              return (
                <li className="history-item" key={entry.id}>
                  <span className="history-icon">
                    <FileText size={20} aria-hidden="true" />
                  </span>
                  <div className="history-customer">
                    <strong>{receipt.customer.organisation}</strong>
                    <span>
                      {type} #{receipt.number} · {dateFormat.format(new Date(`${receipt.date}T00:00:00Z`))}
                    </span>
                  </div>
                  <dl className="history-amounts">
                    <div>
                      <dt>Total</dt>
                      <dd>{formatMoney(totals.total, receipt.currency)}</dd>
                    </div>
                    <div>
                      <dt>Balance due</dt>
                      <dd>{formatMoney(totals.balance, receipt.currency)}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    className="button-secondary"
                    aria-label={`Download ${type.toLowerCase()} ${receipt.number}`}
                    onClick={() => download(entry)}
                    disabled={downloading !== null}
                    aria-busy={downloading === entry.id}
                  >
                    {downloading === entry.id ? "Preparing…" : "Download"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}
