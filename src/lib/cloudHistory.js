import { validHistory } from "./history.js";

export async function requestHistory({ method = "GET", body, viewKey } = {}) {
  const shared = viewKey !== undefined;
  const headers = {};
  if (shared) headers.Authorization = `Bearer ${viewKey}`;
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch("/api/history", {
    method,
    headers,
    credentials: shared ? "omit" : "same-origin",
    cache: "no-store",
    redirect: "error",
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw Object.assign(new Error("Cloud request failed"), { status: response.status });
  }
  const data = await response.json();
  if (method === "POST" ? !data.ok : !validHistory(data.documents)) {
    throw new Error("Invalid history response");
  }
  if (method === "GET" && !shared && !data.viewKey) {
    throw new Error("Owner connection unavailable");
  }
  return data;
}

export function historyLink(key) {
  // The fragment stays out of HTTP requests and referrer headers.
  const url = new URL("/?history=1", window.location.origin);
  url.hash = key;
  return url.href;
}
