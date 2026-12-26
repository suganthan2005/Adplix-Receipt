import { validHistory } from "./history.js";

export async function requestHistory({ shared, change }) {
  const response = await fetch("/api/history", {
    method: change ? "PUT" : "GET",
    headers: change ? { "Content-Type": "application/json" } : {},
    credentials: shared ? "omit" : "same-origin",
    cache: "no-store",
    redirect: "error",
    body: change ? JSON.stringify({ changes: [change] }) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw Object.assign(new Error("Cloud request failed"), { status: response.status });
  }
  // Plain Vite serves the app shell instead of a serverless function.
  if (import.meta.env.DEV && !change && response.headers.get("content-type")?.startsWith("text/html")) {
    return { documents: [] };
  }
  const data = await response.json();
  if (!validHistory(data.documents)) throw new Error("Invalid history response");
  return data;
}
