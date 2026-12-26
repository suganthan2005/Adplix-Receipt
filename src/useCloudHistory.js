import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { combineHistory } from "./lib/history.js";
import { requestHistory } from "./lib/cloudHistory.js";

// This flag only tells us when to resume. The session is an HttpOnly cookie.
const connectionKey = "adplix-cloud-enabled";

function remember(enabled) {
  try {
    if (enabled) localStorage.setItem(connectionKey, "1");
    else localStorage.removeItem(connectionKey);
  } catch { /* A blocked store should not prevent a manual connection. */ }
}

export default function useCloudHistory(local) {
  const [cloud, setCloud] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(null);
  const { documents, pending } = useMemo(
    () => combineHistory(local, cloud?.documents ?? []), [local, cloud],
  );

  const run = useCallback(async (task) => {
    if (running.current) return false;
    running.current = task;
    setBusy(true);
    setError("");
    try {
      const next = await task();
      if (running.current !== task) return false;
      setCloud(next);
      return true;
    } catch (e) {
      if (running.current !== task) return false;
      if (e.status === 401) {
        remember(false);
        setCloud(null);
        setError("Check your owner code and reconnect to cloud history.");
      } else if (e.status === 409) {
        setError("Another save changed the cloud history. Refresh and review before uploading again.");
      } else if (e.status === 413) {
        setError("History is too large to upload. Your browser copies are unchanged.");
      } else {
        setError("Couldn’t sync with the cloud. Check your connection and retry. Local copies are unchanged.");
      }
      return false;
    } finally {
      if (running.current === task) {
        running.current = null;
        setBusy(false);
      }
    }
  }, []);

  const refresh = useCallback(() => run(() => requestHistory()), [run]);

  useEffect(() => {
    const resume = () => {
      try {
        if (localStorage.getItem(connectionKey)) {
          setCloud((current) => current ?? { documents: [] });
          refresh();
        }
      } catch { /* Browser storage may be disabled. */ }
    };
    const onStorage = (event) => {
      if (event.key !== null && event.key !== connectionKey) return;
      if (event.newValue) return resume();
      // Ignore any in-flight response that arrives after another tab signs out.
      running.current = null;
      setBusy(false);
      setError("");
      setCloud(null);
    };
    resume();
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", resume);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", resume);
    };
  }, [refresh]);

  function connect(code) {
    return run(async () => {
      await requestHistory({ method: "POST", body: { action: "connect", code } });
      remember(true);
      // Keep Disconnect available if the session succeeds but storage is offline.
      setCloud({ documents: [] });
      return requestHistory();
    });
  }

  function disconnect() {
    return run(async () => {
      await requestHistory({ method: "POST", body: { action: "disconnect" } });
      remember(false);
      return null;
    });
  }

  function version(id) {
    return cloud?.documents.find((doc) => doc.id === id)?.savedAt ?? null;
  }

  function upload(changes) {
    return run(async () => {
      const data = await requestHistory({ method: "PUT", body: { changes } });
      return { ...cloud, documents: data.documents };
    });
  }

  return {
    documents, busy, error, connected: !!cloud, viewKey: cloud?.viewKey, pending, version,
    refresh, connect, disconnect,
    save: (entry, base) => upload([{ entry, base }]),
    importLocal: () => upload(pending.map((entry) => ({ entry, base: version(entry.id) }))),
  };
}
