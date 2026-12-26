import { createHmac, timingSafeEqual } from "node:crypto";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { metric } from "@vercel/functions";
import { validHistory } from "../src/lib/history.js";

const archive = "history/v1.json";
const cookieName = "__Secure-adplix-owner";
const lifetime = 30 * 24 * 60 * 60;

function matches(value, expected) {
  if (typeof value !== "string") return false;
  const a = Buffer.from(value);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function session(expires, code) {
  // A session for the old private archive must not opt anyone into public uploads.
  const signature = createHmac("sha256", code)
    .update(`history-publisher:${expires}`).digest("base64url");
  return `${expires}.${signature}`;
}

function signedIn(req, code) {
  const token = req.cookies?.[cookieName];
  const expires = token?.split(".")[0];
  return Number(expires) > Date.now() && matches(token, session(expires, code));
}

function setSession(res, code) {
  const value = code ? session(Date.now() + lifetime * 1000, code) : "";
  res.setHeader("Set-Cookie", `${cookieName}=${value}; Path=/api/history; HttpOnly; Secure; SameSite=Strict; Max-Age=${code ? lifetime : 0}`);
}

async function readArchive(storage) {
  const result = await storage.get(archive, { access: "private", useCache: false });
  if (!result) return { documents: [], etag: null };
  const documents = await new Response(result.stream).json();
  if (!validHistory(documents) || !result.blob.etag) {
    throw new Error("Unreadable archive");
  }
  return { documents, etag: result.blob.etag };
}

async function saveChanges(changes, res, storage) {
  if (!Array.isArray(changes) || !changes.length ||
      !validHistory(changes.map((change) => change?.entry))) {
    return res.status(400).json({ error: "Invalid document data." });
  }
  const { documents, etag } = await readArchive(storage);
  const byId = new Map(documents.map((entry) => [entry.id, entry]));
  for (const { entry, base } of changes) {
    const current = byId.get(entry.id);
    if (current && JSON.stringify(current) === JSON.stringify(entry)) continue;
    if ((current?.savedAt ?? null) !== base ||
        (current && Date.parse(entry.savedAt) <= Date.parse(current.savedAt))) {
      return res.status(409).json({ error: "Document changed. Refresh cloud history first." });
    }
    byId.set(entry.id, entry);
  }

  const next = [...byId.values()];
  const data = JSON.stringify(next);
  // Leave room for the response envelope under the function's payload limit.
  if (Buffer.byteLength(data) > 4_000_000) {
    return res.status(413).json({ error: "Cloud history is full." });
  }
  // A competing writer between read and put must never erase another save.
  await storage.put(archive, data, {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
  });
  return res.status(200).json({ documents: next });
}

export default async function handler(req, res) {
  return handleHistory(req, res, { get, put });
}

export async function handleHistory(req, res, storage) {
  const started = performance.now();
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Vary", "Cookie, Authorization");
  try {
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin") return res.status(403).json({ error: "Forbidden" });
    if (!["GET", "POST", "PUT"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST, PUT");
      return res.status(405).json({ error: "Method not allowed." });
    }

    // History is public. Old clients sending a link token stay read-only, even
    // in a browser that also has a valid publishing cookie.
    const link = req.headers.authorization !== undefined;
    const code = process.env.HISTORY_OWNER_CODE?.trim();
    const configured = code?.length >= 32;
    if (req.method === "GET") {
      const { documents } = await readArchive(storage);
      const canPublish = !link && configured && signedIn(req, code);
      return res.status(200).json(canPublish ? { documents, canPublish } : { documents });
    }
    if (link) return res.status(403).json({ error: "Read-only access." });
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"])) {
      return res.status(415).json({ error: "Expected JSON." });
    }
    if (req.method === "POST" && req.body?.action === "disconnect") {
      setSession(res, null);
      return res.status(200).json({ ok: true });
    }
    if (!configured) return res.status(503).json({ error: "Publishing is not configured." });
    if (req.method === "POST") {
      if (req.body?.action !== "connect" || !matches(req.body.code, code)) {
        return res.status(401).json({ error: "Invalid publishing key." });
      }
      setSession(res, code);
      return res.status(200).json({ ok: true });
    }
    if (!signedIn(req, code)) return res.status(401).json({ error: "Publishing access required." });
    return await saveChanges(req.body?.changes, res, storage);
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message)) {
      return res.status(409).json({ error: "Cloud history changed. Refresh and retry." });
    }
    return res.status(503).json({ error: "Cloud history is unavailable." });
  } finally {
    const tags = { outcome: String(res.statusCode) };
    metric("history.requests", 1, tags);
    metric("history.duration_ms", performance.now() - started, tags);
  }
}
