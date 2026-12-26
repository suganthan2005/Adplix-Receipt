import { useState } from "react";
import { Cloud, Link2, RefreshCw, Upload } from "lucide-react";
import { historyLink } from "../lib/cloudHistory.js";

export default function CloudControls({ cloud, exporting }) {
  const [login, setLogin] = useState(false);
  const [copy, setCopy] = useState("");
  const busy = cloud.busy || exporting;
  const count = cloud.pending.length;

  async function connect(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = form.elements.ownerCode.value.trim();
    form.reset();
    if (await cloud.connect(code)) {
      setLogin(false);
      setCopy("");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(historyLink(cloud.viewKey));
      setCopy("copied");
      window.setTimeout(() => setCopy(""), 3000);
    } catch {
      setCopy("manual");
    }
  }

  function uploadLocal() {
    const replacing = cloud.pending.filter((entry) => cloud.version(entry.id)).length;
    if (replacing && !window.confirm(`This upload will replace ${replacing} older cloud ${replacing === 1 ? "copy" : "copies"} with the versions in this browser. Continue?`)) return;
    cloud.importLocal();
  }

  return (
    <div className="history-cloud">
      {cloud.connected ? (
        <>
          <div className="cloud-actions">
            <span className="cloud-connected"><Cloud size={16} /> {cloud.viewKey ? "Cloud connected" : "Cloud history"}</span>
            {cloud.viewKey && count > 0 && (
              <button type="button" className="button-primary" disabled={busy} onClick={uploadLocal}>
                <Upload size={15} /> Upload {count} local {count === 1 ? "document" : "documents"}
              </button>
            )}
            {cloud.viewKey && (
              <button type="button" className="button-secondary" onClick={copyLink}>
                <Link2 size={15} /> {copy === "copied" ? "Link copied" : "Copy read-only link"}
              </button>
            )}
            <button type="button" className="button-secondary" disabled={busy} onClick={cloud.refresh}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button type="button" className="cloud-text" disabled={busy} onClick={cloud.disconnect}>Disconnect</button>
          </div>
          {cloud.viewKey && <p>Anyone with the link can view and download all synced documents, including future ones.</p>}
          {cloud.viewKey && copy === "manual" && (
            <input aria-label="Read-only link" readOnly value={historyLink(cloud.viewKey)} onFocus={(event) => event.target.select()} />
          )}
        </>
      ) : login ? (
        <form onSubmit={connect}>
          <div className="cloud-actions">
            <label htmlFor="owner-code">Owner code</label>
            <input type="password" id="owner-code" name="ownerCode" autoComplete="off" required />
            <button className="button-primary" disabled={busy}>Connect</button>
            <button type="button" className="cloud-text" disabled={busy} onClick={() => setLogin(false)}>Cancel</button>
          </div>
          <p>New downloads will sync automatically. You choose when to upload previous documents.</p>
        </form>
      ) : (
        <div className="cloud-actions">
          <button type="button" className="button-secondary" disabled={busy} onClick={() => setLogin(true)}>
            <Cloud size={16} /> Connect cloud
          </button>
          <span>Access your history on other devices or share a read-only link.</span>
        </div>
      )}
      {cloud.busy && <p role="status">Syncing cloud history…</p>}
      {cloud.error && <p className="history-error" role="alert">{cloud.error}</p>}
    </div>
  );
}
