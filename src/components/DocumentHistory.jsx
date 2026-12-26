import { FileText } from "lucide-react";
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

export default function DocumentHistory({
  documents, error, onOpen, children, shared = false, busy = false, connected = false,
}) {
  return (
    <section
      className="document-history"
      id="document-history"
      aria-labelledby="history-heading"
    >
      <div className="history-heading">
        <div>
          <h2 id="history-heading">Saved invoices & receipts</h2>
          <p>{shared ? "Read-only cloud history. Download a PDF to view the full document."
            : connected ? "Cloud and browser history, newest month first. New downloads sync to the cloud."
            : "Saved on this browser when you download a PDF. Newest month first."}</p>
        </div>
        <span className="history-count">{documents.length} saved</span>
      </div>
      {children}
      {error && <p className="history-error" role="alert">{error}</p>}
      {!documents.length && !error && !busy && (
        <p className="history-empty">
          {shared ? "No documents have been synced yet."
            : "Your downloaded invoices and receipts will appear here, grouped by issue month."}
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
            <span>{entries.length} {entries.length === 1 ? "document" : "documents"}</span>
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
                    aria-label={`${shared ? "Download PDF for" : "Open"} ${type.toLowerCase()} ${receipt.number}`}
                    onClick={() => onOpen(entry)}
                    disabled={busy}
                  >
                    {shared ? "Download PDF" : "Open"}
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
