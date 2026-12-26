import { useEffect } from "react";
import useCloudHistory from "../useCloudHistory.js";
import DocumentHistory from "./DocumentHistory.jsx";

// Never mount the editor or read this device's local history from a shared link.
export default function SharedHistory() {
  const { documents, error, busy } = useCloudHistory({ shared: true });

  useEffect(() => {
    document.title = "Recents · Adplix Media";
    // Strip obsolete secret fragments from previously issued links.
    if (window.location.hash) window.history.replaceState(null, "", "/?history=1");
  }, []);

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="brand">
          <img src="/assets/adplix-logo.png" alt="" />
          <span className="brand-name">adplix <strong>media</strong></span>
          <span className="brand-divider" />
          <span className="brand-tag">RECEIPT STUDIO</span>
        </div>
      </header>
      <main className="workspace start-page">
        <DocumentHistory documents={documents} error={error} loading={busy} />
      </main>
    </div>
  );
}
