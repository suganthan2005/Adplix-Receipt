import { test } from "node:test";
import assert from "node:assert/strict";
import { createInitialReceipt } from "../src/lib/receipt.js";
import {
  HISTORY_KEY, loadDocumentHistory, saveDocument, groupDocumentsByMonth,
} from "../src/lib/history.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

function invoice(number = "192", date = "2026-12-04") {
  return {
    ...createInitialReceipt(number),
    documentType: "INVOICE",
    date,
    customer: { organisation: "Example Studio", phone: "123", contact: "Example" },
    services: [{ id: "1", name: "Website", price: "100", paid: "25" }],
  };
}

test("generated document snapshots persist independently of the editor", () => {
  const storage = memoryStorage();
  const receipt = invoice();
  const saved = saveDocument("invoice-a", receipt, storage);
  receipt.customer.organisation = "Unsaved edit";
  saved[0].receipt.services[0].price = "999";
  const [restored] = loadDocumentHistory(storage);
  assert.equal(restored.id, "invoice-a");
  assert.equal(restored.receipt.customer.organisation, "Example Studio");
  assert.equal(restored.receipt.services[0].price, "100");
  assert.deepEqual(restored.receipt.payment, invoice().payment);
});

test("re-downloading an edited document updates its entry and preserves other records", () => {
  const storage = memoryStorage();
  saveDocument("invoice-a", invoice(), storage);
  saveDocument("invoice-b", invoice("193"), storage);
  const changed = invoice("200", "2026-11-01");
  changed.documentType = "RECEIPT";
  changed.services[0].paid = "75";
  const entries = saveDocument("invoice-a", changed, storage);
  assert.equal(entries.length, 2);
  assert.equal(entries.find((entry) => entry.id === "invoice-b").receipt.number, "193");
  assert.deepEqual(entries.find((entry) => entry.id === "invoice-a").receipt, changed);
  assert.deepEqual(loadDocumentHistory(storage), entries);
});

test("history groups by issue month and sorts newest year, month and day first", () => {
  const storage = memoryStorage();
  for (const [id, date] of [
    ["old-year", "2025-12-31"], ["older-day", "2026-12-01"],
    ["january", "2026-01-30"], ["newer-day", "2026-12-04"],
  ]) saveDocument(id, invoice(id, date), storage);
  const entries = loadDocumentHistory(storage);
  const order = entries.map((entry) => entry.id);
  const months = groupDocumentsByMonth(entries);
  assert.deepEqual(months.map((group) => group.month), ["2026-12", "2026-01", "2025-12"]);
  assert.deepEqual(months[0].documents.map((entry) => entry.id), ["newer-day", "older-day"]);
  assert.deepEqual(entries.map((entry) => entry.id), order, "Grouping must not mutate stored order");
});

test("invalid drafts cannot enter history", () => {
  const storage = memoryStorage();
  const draft = invoice();
  draft.services[0].paid = "101";
  assert.throws(() => saveDocument("invalid", draft, storage), /valid documents/);
  assert.deepEqual(loadDocumentHistory(storage), []);
});

test("unreadable or malformed history is preserved instead of silently overwritten", () => {
  const storage = memoryStorage();
  const valid = saveDocument("invoice-a", invoice(), storage)[0];
  for (const raw of [
    "{broken json", "{}", JSON.stringify([valid, valid]),
    JSON.stringify([{ ...valid, receipt: { ...valid.receipt, customer: { organisation: {} } } }]),
  ]) {
    storage.setItem(HISTORY_KEY, raw);
    assert.throws(() => loadDocumentHistory(storage));
    assert.throws(() => saveDocument("invoice-b", invoice(), storage));
    assert.equal(storage.getItem(HISTORY_KEY), raw);
  }
});

test("a full or blocked store reports a failed save without removing previous documents", () => {
  const storage = memoryStorage();
  saveDocument("invoice-a", invoice(), storage);
  const original = storage.getItem(HISTORY_KEY);
  storage.setItem = () => { throw new Error("Storage full"); };
  assert.throws(() => saveDocument("invoice-b", invoice(), storage), /Storage full/);
  assert.equal(storage.getItem(HISTORY_KEY), original);
  assert.throws(() => loadDocumentHistory({ getItem() { throw new Error("Blocked"); } }), /Blocked/);
});
