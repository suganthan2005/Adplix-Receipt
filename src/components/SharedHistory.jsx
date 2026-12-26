import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { requestHistory } from "../lib/cloudHistory.js";
import { downloadPDF, generateReceipt } from "../lib/document.js";
import DocumentHistory from "./DocumentHistory.jsx";

// Never mount the editor or read this device's local history from a shared link.
export default function SharedHistory() {
  const [documents, setDocuments] = useState([]);
  const [status, setStatus] = useState("Loading cloud history…");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    document.title = "Shared history · Adplix Media";
    const reload = () => window.location.reload();
    window.addEventListener("hashchange", reload);
    async function load() {
      setStatus("Loading cloud history…");
      setError("");
      const viewKey = window.location.hash.slice(1);
      try {
        if (!viewKey) throw new Error("Missing key");
        const data = await requestHistory({ viewKey });
        if (active) setDocuments(data.documents);
      } catch (e) {
        if (!active) return;
        setDocuments([]);
        setError(!viewKey || [401, 403].includes(e.status)
          ? "This history link is incomplete or no longer valid. Ask the owner for a new link."
          : "Couldn’t load shared history. Check your connection and refresh.");
      } finally {
        if (active) setStatus("");
      }
    }
    load();
    return () => {
      active = false;
      window.removeEventListener("hashchange", reload);
    };
  }, [attempt]);

  async function download({ receipt }) {
    setStatus("Preparing PDF…");
    setError("");
    try {
      downloadPDF(await generateReceipt(receipt));
    } catch {
      setError("The PDF could not be downloaded. Please try again.");
    } finally {
      setStatus("");
    }
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="brand">
          <img src="/assets/adplix-logo.png" alt="" />
          <span className="brand-name">adplix <strong>media</strong></span>
          <span className="brand-divider" />
          <span className="brand-tag">SHARED HISTORY</span>
        </div>
      </header>
      <main className="workspace start-page">
        <DocumentHistory documents={documents} error={error} onOpen={download} shared busy={!!status}>
          <div className="history-cloud cloud-actions">
            <button type="button" className="button-secondary" disabled={!!status} onClick={() => setAttempt(attempt + 1)}>
              <RefreshCw size={14} /> Refresh
            </button>
            <span role="status">{status}</span>
          </div>
        </DocumentHistory>
      </main>
    </div>
  );
}
