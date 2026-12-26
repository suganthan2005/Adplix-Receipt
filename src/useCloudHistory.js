import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { combineHistory } from "./lib/history.js";
import { requestHistory } from "./lib/cloudHistory.js";

export default function useCloudHistory({ local, shared = false }) {
  const [cloud, setCloud] = useState({ documents: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const running = useRef(false);
  const documents = useMemo(
    () => shared ? cloud.documents : combineHistory(local, cloud.documents),
    [local, cloud.documents, shared],
  );

  const sync = useCallback(async (change) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await requestHistory({ shared, change });
      setCloud((current) => change ? { ...current, documents: data.documents } : data);
      return true;
    } catch (e) {
      if (e.status === 401) setCloud((current) => ({ ...current, canPublish: false }));
      setError(change
        ? "The PDF downloaded, but the online copy couldn’t be saved."
        : "Couldn’t load all recent documents. Check your connection and reload.");
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [shared]);

  useEffect(() => {
    const refresh = () => sync();
    refresh();
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [sync]);

  const canPublish = !shared && cloud.canPublish === true;
  return {
    documents, busy, error, canPublish,
    save: (entry, base) => canPublish && sync({ entry, base }),
  };
}
