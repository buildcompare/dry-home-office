/* Invoice-from-quote line building. Run: npx tsx src/lib/invoice-from-quote.test.ts */
import assert from "node:assert/strict";
import { calculateInvoiceTotals } from "./invoice-create";
import {
  buildInvoiceItemsFromQuote,
  invoiceTypeForQuoteConversion,
  parseInvoicePortion,
  previousInvoiceCreditNet,
  resolveInvoicePortion,
} from "./invoice-from-quote";

const quoteLines = [
  {
    description: "Chemical damp proof course",
    quantity: 1,
    unit: "item",
    unit_price: 800,
    item_type: "Labour",
    sort_order: 0,
  },
  {
    description: "Replastering",
    quantity: 2,
    unit: "room",
    unit_price: 450,
    item_type: "Labour",
    sort_order: 1,
  },
  {
    description: "Membrane",
    quantity: 10,
    unit: "m2",
    unit_price: 25,
    item_type: "Materials",
    sort_order: 2,
  },
];

const full = buildInvoiceItemsFromQuote({
  quoteLines,
  quoteNumber: "QT-1001",
  quoteTitle: "Basement tanking",
  mode: "full",
});

assert.equal(full.length, 3);
assert.deepEqual(full[0], {
  description: "Chemical damp proof course",
  quantity: 1,
  unit: "item",
  unit_price: 800,
  item_type: "Labour",
});
assert.equal(full[1].quantity, 2);
assert.equal(full[1].unit_price, 450);
assert.equal(full[2].description, "Membrane");
assert.equal(full[2].item_type, "Materials");
assert.equal(full[2].unit, "m2");

const fullTotals = calculateInvoiceTotals(full, true, 20);
assert.equal(fullTotals.subtotal, 1950);
assert.equal(fullTotals.vatAmount, 390);
assert.equal(fullTotals.total, 2340);

const deposit = buildInvoiceItemsFromQuote({
  quoteLines,
  quoteNumber: "QT-1001",
  quoteTitle: "Basement tanking",
  quoteTotal: 2340,
  variations: [{ variation_number: "VAR-1", title: "Extra tanking", amount: 200 }],
  mode: "deposit",
});
assert.equal(deposit.length, 2);
assert.deepEqual(deposit[0], {
  description: "Deposit (25%) – Original quotation QT-1001 – Basement tanking",
  quantity: 1,
  unit: "item",
  unit_price: 585,
  item_type: "Labour",
});
assert.equal(deposit[1].description, "Deposit (25%) – VAR-1 – Extra tanking");
assert.equal(deposit[1].unit_price, 50);

const depositTotals = calculateInvoiceTotals(deposit, false, 20);
assert.equal(depositTotals.subtotal, 635);
assert.equal(depositTotals.total, 635);
assert.equal(depositTotals.vatAmount, 0);

const final = buildInvoiceItemsFromQuote({
  quoteLines,
  variations: [{ variation_number: "VAR-1", title: "Extra tanking", amount: 200 }],
  previousInvoices: [
    {
      invoice_number: "INV-0042",
      invoice_type: "Deposit",
      subtotal: 487.5,
      vat_amount: 97.5,
      amount: 585,
    },
  ],
  mode: "final",
});

assert.equal(final[3].description, "VAR-1 – Extra tanking");
assert.equal(final[3].unit_price, 200);
assert.equal(final[4].description, "Less deposit paid (INV-0042)");
assert.equal(final[4].unit_price, -487.5);
assert.equal(final[4].item_type, "Labour");

const finalTotals = calculateInvoiceTotals(final, true, 20);
assert.equal(finalTotals.subtotal, 1662.5);
assert.equal(finalTotals.total, 1995);
assert.equal(finalTotals.total, moneyCheck(2340 + 240 - 585));

function moneyCheck(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const fallback = buildInvoiceItemsFromQuote({
  quoteLines: [],
  quoteNumber: "QT-9",
  quoteTitle: "Survey works",
  quoteTotal: 1200,
  mode: "full",
});
assert.equal(fallback.length, 1);
assert.equal(fallback[0].description, "Original quotation QT-9 – Survey works");
assert.equal(fallback[0].unit_price, 1200);

assert.equal(previousInvoiceCreditNet({ amount: 585, vat_amount: 97.5 }), 487.5);
assert.equal(previousInvoiceCreditNet({ subtotal: 487.5, amount: 585, vat_amount: 97.5 }), 487.5);
assert.equal(
  previousInvoiceCreditNet(
    { subtotal: 585, amount: 585, vat_amount: 0, vat_enabled: false },
    { vatEnabled: true, vatRate: 20 }
  ),
  487.5
);
assert.equal(
  previousInvoiceCreditNet(
    { subtotal: 487.5, amount: 487.5, vat_amount: 0, vat_enabled: false },
    { vatEnabled: false, vatRate: 20 }
  ),
  487.5
);

const finalAfterLegacyDeposit = buildInvoiceItemsFromQuote({
  quoteLines,
  previousInvoices: [
    {
      invoice_number: "INV-0042",
      invoice_type: "Deposit",
      subtotal: 585,
      vat_amount: 0,
      amount: 585,
      vat_enabled: false,
    },
  ],
  mode: "final",
  vatEnabled: true,
  vatRate: 20,
});
assert.equal(finalAfterLegacyDeposit[3].description, "Less deposit paid (INV-0042)");
assert.equal(finalAfterLegacyDeposit[3].unit_price, -487.5);
assert.equal(calculateInvoiceTotals(finalAfterLegacyDeposit, true, 20).total, 1755);

assert.equal(parseInvoicePortion("full"), "full");
assert.equal(parseInvoicePortion("deposit"), "deposit");
assert.equal(parseInvoicePortion("final"), "final");
assert.equal(parseInvoicePortion("other"), "");
assert.equal(resolveInvoicePortion("", 0), "full");
assert.equal(resolveInvoicePortion("", 100), "final");
assert.equal(resolveInvoicePortion("deposit", 0), "deposit");
assert.equal(invoiceTypeForQuoteConversion("full", 0), "Final");
assert.equal(invoiceTypeForQuoteConversion("deposit", 0), "Deposit");
assert.equal(invoiceTypeForQuoteConversion("final", 200), "Final");

console.log("invoice-from-quote tests passed");
