import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createInitialReceipt } from "../src/lib/receipt.js";
import { generateReceipt } from "../src/lib/document.js";

// Only the engine's same-origin static assets are mocked. PDF generation is real.
globalThis.document = { baseURI: "http://receipt.test/" };
globalThis.location = { origin: "http://receipt.test" };
globalThis.fetch = async (url) => {
  assert.equal(url.origin, "http://receipt.test");
  const bytes = await readFile(
    new URL(`../public${url.pathname}`, import.meta.url),
  );
  return new Response(bytes);
};

const example = () => ({
  ...createInitialReceipt("184"),
  customer: { organisation: "Example Studio", contact: "", phone: "" },
  services: [{ id: "1", name: "Example service", price: "30000", paid: "30000" }],
});

async function checkDocument(receipt) {
  const result = await generateReceipt(receipt);
  const data = new Uint8Array(await result.blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(data.slice(0, 5)), "%PDF-");
  const pdf = await getDocument({ data, useSystemFonts: false }).promise;
  assert.equal(pdf.numPages, result.pages.length);
  const allText = [];
  const links = [];
  for (let i = 0; i < pdf.numPages; i++) {
    const page = await pdf.getPage(i + 1);
    const layout = result.pages[i];
    const viewport = page.getViewport({ scale: 1 });
    assert.ok(Math.abs(viewport.width - 595.28) < 0.1);
    assert.ok(Math.abs(viewport.height - 841.89) < 0.1);
    for (const annotation of await page.getAnnotations()) {
      if (annotation.subtype === "Link") {
        const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(
          annotation.rect,
        );
        links.push({
          page: i,
          url: annotation.unsafeUrl,
          rect: [
            Math.min(x1, x2),
            Math.min(y1, y2),
            Math.max(x1, x2),
            Math.max(y1, y2),
          ],
        });
      }
    }
    const content = await page.getTextContent();
    const actual = content.items.filter(
      (item) => typeof item.str === "string" && item.str.trim(),
    );
    const expected = layout.elements.filter(
      (element) => element.kind === "text" && element.text.trim(),
    );
    // Extraction contains exactly the same selectable strings as the SVG preview.
    const normalise = (strings) => strings.join("").replace(/\s+/gu, "");
    assert.equal(
      normalise(actual.map((item) => item.str)),
      normalise(expected.map((element) => element.text)),
    );
    for (const item of actual) {
      const x = item.transform[4],
        y = viewport.height - item.transform[5];
      assert.ok(
        x >= -0.1 && x + item.width <= viewport.width + 0.1,
        `Clipped horizontally: ${item.str}`,
      );
      assert.ok(
        y >= item.height * 0.7 && y <= viewport.height - 10,
        `Clipped vertically: ${item.str}`,
      );
    }
    for (const element of layout.elements) {
      if (element.kind !== "text") {
        assert.ok(element.x >= 0 && element.y >= 0);
        assert.ok(element.x + element.width <= layout.width + 0.1);
        assert.ok(element.y + element.height <= layout.height + 0.1);
      }
    }
    allText.push(...actual.map((item) => item.str));
  }
  await pdf.destroy();
  return { ...result, text: allText.join(" "), links };
}

test("receipts and invoices embed the exact UPI destination across the whole pay button", async () => {
  for (const documentType of ["RECEIPT", "INVOICE"]) {
    const result = await checkDocument({ ...example(), documentType });
    assert.match(result.text, /Click here to pay/);
    assert.equal(result.pages.length, 1);
    assert.equal(result.links.length, 1);
    const [link] = result.links;
    assert.equal(
      link.url,
      "upi://pay?pa=azhiq2004-2@oksbi&pn=Mohamed%20Ashiq%20A&aid=uGICAgMC4wcv_AQ",
    );
    const page = result.pages[link.page];
    const label = page.elements.find(
      (element) => element.text === "Click here to pay",
    );
    const button = page.elements.find(
      (element) =>
        element.kind === "rect" &&
        element.x < label.x && element.x + element.width > label.x &&
        element.y < label.y && element.y + element.height > label.y,
    );
    assert.ok(button, "The payment label must be inside a visible button");
    const bounds = [
      button.x, button.y, button.x + button.width, button.y + button.height,
    ];
    for (const [index, expected] of bounds.entries()) {
      assert.ok(
        Math.abs(link.rect[index] - expected) < 0.1,
        "The entire visible button must be clickable",
      );
    }
  }
});

test("reference-style receipt has one A4 page and actual selectable text", async () => {
  const receipt = example();
  receipt.payment = {
    name: "Example Account Holder",
    bank: "Example Bank",
    account: "TEST-ACCOUNT",
    ifsc: "TEST-CODE",
  };
  const result = await checkDocument(receipt);
  assert.equal(result.pages.length, 1);
  assert.match(result.text, /Example Studio/);
  assert.match(result.text, /₹30,000\.00/);
  assert.match(result.text, /BALANCE DUE ₹0\.00/);
  assert.match(result.text, /Zero rupees only/);
  assert.equal(result.filename, "receipt-184.pdf");
});

test("invoice 192 and receipts show total, paid, and the actual balance in the PDF", async () => {
  for (const documentType of ["INVOICE", "RECEIPT"]) {
    const receipt = {
      ...example(),
      documentType,
      number: "192",
      date: "2026-12-04",
      customer: { organisation: "Harivel promoters", contact: "Ramaraj", phone: "9750223381" },
      services: [
        { id: "1", name: "Social media handling + lead generation", price: "20000", paid: "10000" },
        { id: "2", name: "Ads", price: "5000", paid: "0" },
      ],
    };
    const result = await checkDocument(receipt);
    assert.equal(result.pages.length, 1);
    assert.match(result.text, /TOTAL AMOUNT ₹25,000\.00 AMOUNT PAID ₹10,000\.00 BALANCE DUE ₹15,000\.00/);
    assert.match(result.text, /Fifteen thousand rupees only/);
    assert.doesNotMatch(result.text, /Twenty-five thousand rupees only/);
    assert.match(result.text, /Name: ADPLIXMEDIA Bank: SBI BANK Account: 45591853212 IFSC: SBIN0012793/);
  }
});

test("edited and cleared payment details appear correctly in the exported document", async () => {
  const receipt = example();
  receipt.payment = { name: "Another Holder", bank: "Another Bank", account: "123456", ifsc: "" };
  let result = await checkDocument(receipt);
  assert.match(result.text, /Name: Another Holder Bank: Another Bank Account: 123456/);
  assert.doesNotMatch(result.text, /ADPLIXMEDIA|SBI BANK|45591853212|IFSC:/);
  receipt.payment = { name: "", bank: "", account: "", ifsc: "" };
  result = await checkDocument(receipt);
  assert.doesNotMatch(result.text, /Name:|Bank:|Account:|IFSC:/);
  assert.equal(result.links.length, 1);
});

test("payment summaries distinguish unpaid, partially paid, and fully paid amounts", async () => {
  for (const [currency, price, paid, expected, words] of [
    ["INR", "100", "", "₹100.00", "One hundred rupees only"],
    ["INR", "100", "0", "₹100.00", "One hundred rupees only"],
    ["INR", "100", "100", "₹0.00", "Zero rupees only"],
    ["USD", "0.30", "0.10", "$0.20", "Zero dollars and twenty cents only"],
    ["JPY", "1000", "250", "¥750", "Seven hundred fifty yen only"],
    ["KWD", "12.345", "2.123", "KWD 10.222", "Ten dinars and two hundred twenty-two fils only"],
  ]) {
    const receipt = { ...example(), currency, services: [{ id: "1", name: "Service", price, paid }] };
    const result = await checkDocument(receipt);
    assert.ok(result.text.includes(`BALANCE DUE ${expected}`), result.text);
    assert.ok(result.text.includes(words), result.text);
  }
});

test("invalid drafts never show a fabricated zero or negative balance", async () => {
  for (const [price, paid] of [["", ""], ["abc", ""], ["100", "abc"], ["100", "101"]]) {
    const receipt = { ...example(), services: [{ id: "1", name: "Service", price, paid }] };
    const result = await checkDocument(receipt);
    assert.match(result.text, /TOTAL AMOUNT — AMOUNT PAID — BALANCE DUE —/);
    assert.doesNotMatch(result.text, /Zero rupees only|-₹/);
  }
});

test("many services and 2000-character unbroken names paginate without clipping", async () => {
  const receipt = example();
  receipt.customer.organisation = "W".repeat(2000);
  receipt.services = Array.from({ length: 30 }, (_, index) => ({
    id: String(index),
    name: index === 0 ? "M".repeat(2000) : `Production service ${index + 1}`,
    price: "10.25",
    paid: "5",
  }));
  const result = await checkDocument(receipt);
  assert.ok(result.pages.length > 4);
  assert.match(result.text, /Production service 30/);
  assert.match(result.text, /₹307\.50/);
  assert.equal(
    result.pages
      .flatMap((page) => page.elements)
      .filter((element) => element.text === "BALANCE DUE").length,
    1,
  );
});

test("very long payment details continue on extra pages without losing text", async () => {
  const receipt = example();
  receipt.payment.name = "Account holder ".repeat(180);
  const result = await checkDocument(receipt);
  assert.ok(result.pages.length > 1);
  assert.match(result.text, /PAYMENT METHOD \(CONTINUED\)/);
  assert.equal(result.links.length, 1);
  assert.equal(result.links[0].page, result.pages.length - 1);
  assert.match(result.text, /Click here to pay/);
});

test("each supported currency exports exact text, and invoice is optional", async () => {
  for (const [currency, price, expected] of [
    ["USD", "0.30", "$0.30"],
    ["EUR", "15.50", "€15.50"],
    ["GBP", "1.01", "£1.01"],
    ["JPY", "1000", "¥1,000"],
    ["KWD", "12.345", "KWD 12.345"],
  ]) {
    const receipt = example();
    receipt.currency = currency;
    receipt.documentType = "INVOICE";
    receipt.services = [
      { id: "1", name: "Example service", price, paid: price },
    ];
    const result = await checkDocument(receipt);
    assert.ok(result.text.includes(expected));
    assert.match(result.text, /INVOICE/);
    assert.equal(result.filename, "invoice-184.pdf");
  }
});
