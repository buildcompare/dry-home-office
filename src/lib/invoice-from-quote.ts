/*
 * Build editable invoice lines from a quote, used by the New Invoice
 * form so a quote can be converted with the same descriptions, quantities
 * and prices. A 25% deposit still uses the original single summary
 * line (plus any variation summaries). Final-balance invoices use the
 * quote lines plus a credit for amounts already invoiced.
 */

import { invoiceRowTotal, money } from "@/lib/money";

export type InvoiceQuoteItem = {
  description: string;
  quantity: number;
  unit: string;
  unit_price: number;
  item_type: "Labour" | "Materials";
};

export type QuoteSourceLine = {
  description?: string | null;
  quantity?: number | string | null;
  unit?: string | null;
  unit_price?: number | string | null;
  item_type?: string | null;
  sort_order?: number | null;
};

export type VariationSourceLine = {
  variation_number?: string | null;
  title?: string | null;
  amount?: number | string | null;
};

export type PreviousInvoiceSource = {
  invoice_number?: string | null;
  invoice_type?: string | null;
  subtotal?: number | string | null;
  vat_amount?: number | string | null;
  amount?: number | string | null;
  vat_enabled?: boolean | null;
};

export type InvoiceFromQuoteMode = "full" | "deposit" | "final";

function itemType(value: string | null | undefined): "Labour" | "Materials" {
  return value === "Materials" ? "Materials" : "Labour";
}

function quoteItem(line: QuoteSourceLine): InvoiceQuoteItem | null {
  const description = String(line.description ?? "").trim();
  const quantityRaw = Number(line.quantity ?? 1);
  const quantity = Number.isFinite(quantityRaw) && quantityRaw !== 0 ? quantityRaw : 1;
  const unitPrice = money(Number(line.unit_price ?? 0));

  if (!description && unitPrice === 0) {
    return null;
  }

  return {
    description: description || "Item",
    quantity,
    unit: String(line.unit ?? "").trim() || "item",
    unit_price: unitPrice,
    item_type: itemType(line.item_type),
  };
}

function variationItem(variation: VariationSourceLine): InvoiceQuoteItem | null {
  const amount = money(Number(variation.amount ?? 0));

  if (amount === 0) {
    return null;
  }

  const reference = String(variation.variation_number || "Variation").trim();
  const title = String(variation.title ?? "").trim();

  return {
    description: title ? `${reference} – ${title}` : reference,
    quantity: 1,
    unit: "item",
    unit_price: amount,
    item_type: "Labour",
  };
}

function fallbackQuoteItem(
  quoteNumber?: string | null,
  quoteTitle?: string | null,
  quoteTotal = 0
): InvoiceQuoteItem | null {
  const remaining = money(quoteTotal);

  if (remaining <= 0) {
    return null;
  }

  const reference = quoteNumber ? ` ${quoteNumber}` : "";
  const title = quoteTitle ? ` – ${quoteTitle}` : "";

  return {
    description: `Original quotation${reference}${title}`,
    quantity: 1,
    unit: "item",
    unit_price: remaining,
    item_type: "Labour",
  };
}

function creditLabel(invoice: PreviousInvoiceSource) {
  const number = String(invoice.invoice_number ?? "").trim();
  const suffix = number ? ` (${number})` : "";
  const type = String(invoice.invoice_type ?? "").trim().toLowerCase();

  if (type === "deposit") {
    return `Less deposit paid${suffix}`;
  }

  return `Less invoiced${suffix}`;
}

/**
 * Credit the ex-VAT amount already invoiced so that, with the same VAT
 * setting as the quote, the invoice total matches the remaining balance.
 *
 * Older deposit invoices stored 25% of the gross quote total with VAT
 * switched off. When the new invoice has VAT, that gross figure is
 * converted back to a net credit so "Less deposit paid" still leaves
 * the correct remaining balance.
 */
export function previousInvoiceCreditNet(
  invoice: PreviousInvoiceSource,
  next?: { vatEnabled: boolean; vatRate: number }
) {
  const subtotal = money(Number(invoice.subtotal ?? 0));
  const vatAmount = money(Number(invoice.vat_amount ?? 0));
  const amount = money(Number(invoice.amount ?? 0));
  const gross = amount !== 0 ? amount : money(subtotal + vatAmount);
  const previousVatOn = Boolean(invoice.vat_enabled) || vatAmount > 0;
  const nextVatOn = Boolean(next?.vatEnabled) && Number(next?.vatRate ?? 0) > 0;

  if (nextVatOn && !previousVatOn && gross !== 0) {
    return money(gross / (1 + Number(next!.vatRate) / 100));
  }

  if (subtotal !== 0) {
    return subtotal;
  }

  if (gross !== 0) {
    return money(gross - vatAmount);
  }

  return 0;
}

function remainingAfterInvoiced(value: number, alreadyAllocated: number) {
  const allocated = Math.min(value, Math.max(0, alreadyAllocated));
  return {
    remaining: money(Math.max(0, value - allocated)),
    leftover: money(Math.max(0, alreadyAllocated - allocated)),
  };
}

function depositSummaryItems(options: {
  quoteNumber?: string | null;
  quoteTitle?: string | null;
  quoteTotal?: number;
  variations?: VariationSourceLine[];
  previousInvoices?: PreviousInvoiceSource[];
}): InvoiceQuoteItem[] {
  let allocated = money(
    (options.previousInvoices ?? []).reduce(
      (sum, invoice) => sum + invoiceRowTotal(invoice),
      0
    )
  );

  const original = remainingAfterInvoiced(money(options.quoteTotal ?? 0), allocated);
  allocated = original.leftover;

  const items: InvoiceQuoteItem[] = [];
  const quoteItem = fallbackQuoteItem(
    options.quoteNumber,
    options.quoteTitle,
    original.remaining
  );
  if (quoteItem) {
    items.push(quoteItem);
  }

  for (const variation of options.variations ?? []) {
    const value = money(Number(variation.amount ?? 0));
    const slice = remainingAfterInvoiced(value, allocated);
    allocated = slice.leftover;

    if (slice.remaining <= 0) {
      continue;
    }

    const item = variationItem({ ...variation, amount: slice.remaining });
    if (item) {
      items.push(item);
    }
  }

  return items.map((item) => ({
    ...item,
    unit_price: money(Number(item.unit_price || 0) / 4),
    description: `Deposit (25%) – ${item.description}`,
  }));
}

export function buildInvoiceItemsFromQuote(options: {
  quoteLines: QuoteSourceLine[];
  quoteNumber?: string | null;
  quoteTitle?: string | null;
  quoteTotal?: number;
  variations?: VariationSourceLine[];
  previousInvoices?: PreviousInvoiceSource[];
  mode: InvoiceFromQuoteMode;
  vatEnabled?: boolean;
  vatRate?: number;
}): InvoiceQuoteItem[] {
  if (options.mode === "deposit") {
    return depositSummaryItems(options);
  }

  const quoteItems = [...options.quoteLines]
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
    .map(quoteItem)
    .filter((item): item is InvoiceQuoteItem => item !== null);

  const items: InvoiceQuoteItem[] = quoteItems.length
    ? quoteItems
    : [fallbackQuoteItem(options.quoteNumber, options.quoteTitle, options.quoteTotal ?? 0)].filter(
        (item): item is InvoiceQuoteItem => item !== null
      );

  for (const variation of options.variations ?? []) {
    const item = variationItem(variation);
    if (item) {
      items.push(item);
    }
  }

  if (options.mode === "full" || options.mode === "final") {
    const nextVat = {
      vatEnabled: Boolean(options.vatEnabled),
      vatRate: Number(options.vatRate ?? 20) || 20,
    };

    for (const invoice of options.previousInvoices ?? []) {
      const credit = previousInvoiceCreditNet(invoice, nextVat);

      if (credit === 0) {
        continue;
      }

      items.push({
        description: creditLabel(invoice),
        quantity: 1,
        unit: "item",
        unit_price: money(-credit),
        item_type: "Labour",
      });
    }
  }

  return items;
}

export function invoiceTypeForQuoteConversion(
  mode: InvoiceFromQuoteMode,
  alreadyInvoiced: number
) {
  if (mode === "deposit") {
    return "Deposit";
  }

  if (mode === "full" || mode === "final") {
    return "Final";
  }

  return alreadyInvoiced > 0 ? "Interim" : "Final";
}

export function parseInvoicePortion(value: string | undefined): InvoiceFromQuoteMode | "" {
  if (value === "deposit" || value === "final" || value === "full") {
    return value;
  }

  return "";
}

/**
 * When opening the New Invoice form from a quote with no portion chosen,
 * use every quote line if nothing has been invoiced yet.
 */
export function resolveInvoicePortion(
  requested: InvoiceFromQuoteMode | "",
  alreadyInvoiced: number
): InvoiceFromQuoteMode {
  if (requested) {
    return requested;
  }

  return alreadyInvoiced > 0 ? "final" : "full";
}
