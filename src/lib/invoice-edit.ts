/*
 * Rules for editing an invoice before it has been sent, shared by the
 * Edit Invoice button, the edit page and the updateInvoice server action.
 *
 * An invoice can be edited only while it is a plain Draft: not emailed,
 * not viewed, not paid (fully or part) and without any recorded payment.
 * Sent, Viewed, Part Paid, Paid, Overdue and Cancelled invoices are never
 * editable.
 */

import type { createClient } from "@/lib/supabase/server";
import { invoiceRowTotal, money } from "@/lib/money";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type InvoiceEditState = {
  status?: string | null;
  sent_at?: string | null;
  sent_to?: string | null;
  viewed_at?: string | null;
  paid_at?: string | null;
  amount_paid?: number | string | null;
};

/**
 * Returns why the invoice cannot be edited, or null when it can.
 * `paymentCount` is the number of recorded payments against the invoice.
 */
export function invoiceEditBlockReason(
  invoice: InvoiceEditState,
  paymentCount = 0
): string | null {
  const status = String(invoice.status ?? "").trim();

  if (status !== "Draft") {
    return status
      ? `This invoice is ${status} and can no longer be edited.`
      : "This invoice can no longer be edited.";
  }

  if (invoice.sent_at || invoice.sent_to) {
    return "This invoice has already been sent and can no longer be edited.";
  }

  if (invoice.viewed_at) {
    return "This invoice has already been viewed and can no longer be edited.";
  }

  if (invoice.paid_at || Number(invoice.amount_paid ?? 0) > 0 || paymentCount > 0) {
    return "This invoice has payments recorded and can no longer be edited.";
  }

  return null;
}

export function canEditInvoice(
  invoice: InvoiceEditState,
  paymentCount = 0
) {
  return invoiceEditBlockReason(invoice, paymentCount) === null;
}

export type InvoiceBalanceCap = {
  kind: "job" | "contract";
  /** Approved job value (quote + accepted variations) or contract amount. */
  approved: number;
  /** Everything invoiced elsewhere, not counting the invoice being edited. */
  alreadyInvoiced: number;
  /** The most this invoice may total. */
  remaining: number;
};

/**
 * The same ceiling addInvoice applies, worked out for an existing invoice
 * by leaving that invoice out of "already invoiced". Returns null when the
 * invoice has no quote or contract and so has no ceiling.
 */
export async function loadInvoiceBalanceCap(
  supabase: SupabaseServerClient,
  invoice: {
    id: string;
    quote_id: string | null;
    contract_id: string | null;
    job_id: string | null;
  }
): Promise<InvoiceBalanceCap | null> {
  if (invoice.quote_id) {
    const { data: quote, error: quoteError } = await supabase
      .from("quotes")
      .select("id, amount")
      .eq("id", invoice.quote_id)
      .single();

    if (quoteError || !quote) {
      throw new Error("The linked quote could not be found.");
    }

    const quoteTotal = money(Number(quote.amount ?? 0));

    if (quoteTotal <= 0) {
      throw new Error("The linked quote does not have a valid total.");
    }

    let acceptedVariationValue = 0;

    if (invoice.job_id) {
      const { data: variations, error: variationsError } = await supabase
        .from("variations")
        .select("id, quote_id, amount, status")
        .eq("job_id", invoice.job_id)
        .eq("status", "Accepted");

      if (variationsError) {
        throw new Error("Unable to calculate the accepted variation value.");
      }

      acceptedVariationValue = money(
        (variations ?? [])
          .filter(
            (variation) =>
              !variation.quote_id || variation.quote_id === invoice.quote_id
          )
          .reduce((sum, variation) => sum + Number(variation.amount ?? 0), 0)
      );
    }

    const approved = money(quoteTotal + acceptedVariationValue);

    let invoicesQuery = supabase
      .from("invoices")
      .select("id, amount, subtotal, vat_amount, status")
      .neq("status", "Cancelled")
      .neq("id", invoice.id);

    invoicesQuery = invoice.job_id
      ? invoicesQuery.eq("job_id", invoice.job_id)
      : invoicesQuery.eq("quote_id", invoice.quote_id);

    const { data: others, error: othersError } = await invoicesQuery;

    if (othersError) {
      throw new Error("Unable to calculate the amount already invoiced.");
    }

    const alreadyInvoiced = money(
      (others ?? []).reduce((sum, row) => sum + invoiceRowTotal(row), 0)
    );

    return {
      kind: "job",
      approved,
      alreadyInvoiced,
      remaining: money(Math.max(0, approved - alreadyInvoiced)),
    };
  }

  if (invoice.contract_id) {
    const { data: contract, error: contractError } = await supabase
      .from("contracts")
      .select("id, amount")
      .eq("id", invoice.contract_id)
      .single();

    if (contractError || !contract) {
      throw new Error("Unable to calculate the contract balance.");
    }

    const contractTotal = money(Number(contract.amount ?? 0));

    if (contractTotal <= 0) {
      return null;
    }

    const { data: others, error: othersError } = await supabase
      .from("invoices")
      .select("id, amount, subtotal, vat_amount, status")
      .eq("contract_id", invoice.contract_id)
      .neq("status", "Cancelled")
      .neq("id", invoice.id);

    if (othersError) {
      throw new Error("Unable to calculate the amount already invoiced.");
    }

    const alreadyInvoiced = money(
      (others ?? []).reduce((sum, row) => sum + invoiceRowTotal(row), 0)
    );

    return {
      kind: "contract",
      approved: contractTotal,
      alreadyInvoiced,
      remaining: money(Math.max(0, contractTotal - alreadyInvoiced)),
    };
  }

  return null;
}
