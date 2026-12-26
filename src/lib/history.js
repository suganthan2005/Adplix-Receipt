import { validateReceipt } from "./receipt.js";

export const HISTORY_KEY = "adplix-document-history-v1";

function validEntry(entry) {
  const receipt = entry?.receipt;
  const strings = (value, keys) =>
    keys.every((key) => typeof value?.[key] === "string");
  return (
    typeof entry?.id === "string" &&
    entry.id.length > 0 &&
    typeof entry.savedAt === "string" &&
    Number.isFinite(Date.parse(entry.savedAt)) &&
    ["INVOICE", "RECEIPT"].includes(receipt?.documentType) &&
    strings(receipt, ["number", "date", "currency"]) &&
    strings(receipt.customer, ["organisation", "phone", "contact"]) &&
    strings(receipt.business, ["name", "email", "phone", "location"]) &&
    strings(receipt.payment, ["name", "bank", "account", "ifsc"]) &&
    Array.isArray(receipt.services) &&
    receipt.services.every((service) =>
      strings(service, ["id", "name", "price", "paid"]),
    ) &&
    Object.keys(validateReceipt(receipt)).length === 0
  );
}

export function validHistory(entries) {
  return (
    Array.isArray(entries) &&
    entries.every(validEntry) &&
    new Set(entries.map((entry) => entry.id)).size === entries.length
  );
}

export function loadDocumentHistory(storage = globalThis.localStorage) {
  const saved = storage.getItem(HISTORY_KEY);
  if (saved === null) return [];
  const entries = JSON.parse(saved);
  if (!validHistory(entries)) {
    throw new Error("Saved document history could not be read.");
  }
  return entries;
}

// Keep cloud-only records out of browser storage, including after sign-out.
export function combineHistory(local, remote) {
  const byId = new Map(remote.map((entry) => [entry.id, entry]));
  const pending = [];
  for (const entry of local) {
    const cloud = byId.get(entry.id);
    if (!cloud || Date.parse(entry.savedAt) > Date.parse(cloud.savedAt)) {
      pending.push(entry);
      byId.set(entry.id, entry);
    }
  }
  return { documents: [...byId.values()], pending };
}

export function historyEntry(id, receipt) {
  const entry = {
    id,
    receipt: structuredClone(receipt),
    savedAt: new Date().toISOString(),
  };
  if (!validEntry(entry)) throw new Error("Only valid documents can be saved.");
  return entry;
}

export function saveDocument(id, receipt, storage = globalThis.localStorage) {
  return saveHistoryEntry(historyEntry(id, receipt), storage);
}

export function saveHistoryEntry(entry, storage = globalThis.localStorage) {
  if (!validEntry(entry)) throw new Error("Only valid documents can be saved.");
  // Read the current store so saving from another tab preserves its documents.
  const entries = loadDocumentHistory(storage);
  const next = [...entries.filter((saved) => saved.id !== entry.id), entry];
  storage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function groupDocumentsByMonth(entries) {
  const sorted = [...entries].sort((a, b) =>
    b.receipt.date.localeCompare(a.receipt.date) ||
    b.savedAt.localeCompare(a.savedAt) ||
    a.id.localeCompare(b.id),
  );
  const months = new Map();
  for (const entry of sorted) {
    const month = entry.receipt.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(entry);
  }
  return [...months].map(([month, documents]) => ({ month, documents }));
}
