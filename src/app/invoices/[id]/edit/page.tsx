import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import Sidebar from "@/components/Sidebar";
import type { InvoiceDefaultItem } from "@/components/InvoiceForm";
import { createClient } from "@/lib/supabase/server";
import {
  invoiceEditBlockReason,
  loadInvoiceBalanceCap,
} from "@/lib/invoice-edit";

import InvoiceFormFields from "../../invoice-form-fields";
import { updateInvoice } from "../../actions";

type EditInvoicePageProps = {
  params: Promise<{
    id: string;
  }>;

  searchParams: Promise<{
    error?: string;
  }>;
};

type Linked<T> = T | T[] | null;

function first<T>(value: Linked<T>): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function EditInvoicePage({
  params,
  searchParams,
}: EditInvoicePageProps) {
  const { id } = await params;
  const query = await searchParams;

  const supabase = await createClient();

  const { data: invoice } = await supabase
    .from("invoices")
    .select(`
      id,
      invoice_number,
      client_id,
      job_id,
      quote_id,
      contract_id,
      title,
      description,
      invoice_type,
      status,
      invoice_date,
      due_date,
      vat_enabled,
      vat_rate,
      amount_paid,
      customer_message,
      payment_terms,
      internal_notes,
      sent_to,
      sent_at,
      viewed_at,
      paid_at,
      clients (
        id,
        display_name,
        first_name,
        last_name
      ),
      jobs (
        id,
        job_number,
        title
      ),
      quotes (
        id,
        quote_number,
        title
      ),
      contracts (
        id,
        contract_number,
        title
      )
    `)
    .eq("id", id)
    .maybeSingle();

  if (!invoice) {
    notFound();
  }

  const [itemsResult, paymentsResult] = await Promise.all([
    supabase
      .from("invoice_items")
      .select(
        "id, description, quantity, unit, unit_price, item_type, sort_order"
      )
      .eq("invoice_id", id)
      .order("sort_order", { ascending: true }),

    supabase
      .from("invoice_payments")
      .select("id", { count: "exact", head: true })
      .eq("invoice_id", id),
  ]);

  // A sent (or paid, viewed, cancelled...) invoice can't be edited:
  // send the user back to the invoice with the reason.
  const blockReason = invoiceEditBlockReason(
    invoice,
    paymentsResult.count ?? 0
  );

  if (blockReason) {
    redirect(
      `/invoices/${invoice.id}?error=${encodeURIComponent(blockReason)}`
    );
  }

  const client = first(invoice.clients);
  const job = first(invoice.jobs);
  const quote = first(invoice.quotes);
  const contract = first(invoice.contracts);

  const clientLabel =
    client?.display_name ||
    [client?.first_name, client?.last_name].filter(Boolean).join(" ") ||
    "Unknown client";

  const jobLabel = job
    ? job.title
      ? `${job.job_number || "Job"} — ${job.title}`
      : job.job_number || "Job"
    : "";

  let cap = null as Awaited<ReturnType<typeof loadInvoiceBalanceCap>>;
  let capError = "";

  try {
    cap = await loadInvoiceBalanceCap(supabase, invoice);
  } catch (error) {
    capError =
      error instanceof Error
        ? error.message
        : "The remaining balance could not be checked.";
  }

  // Stored lines are shown exactly as saved, so a 25% deposit invoice
  // stays a single summary line.
  const defaultItems: InvoiceDefaultItem[] = (itemsResult.data ?? []).map(
    (item) => ({
      description: item.description ?? "",
      quantity: Number(item.quantity ?? 1),
      unit: item.unit || "item",
      unit_price: Number(item.unit_price ?? 0),
      item_type:
        item.item_type === "Materials"
          ? ("Materials" as const)
          : ("Labour" as const),
    })
  );

  const invoiceLabel = invoice.invoice_number || "Invoice";

  return (
    <div className="flex min-h-screen bg-slate-100">
      <Sidebar />

      <main className="flex-1 p-8">
        <div className="mx-auto max-w-5xl space-y-6">
          <div>
            <Link
              href={`/invoices/${invoice.id}`}
              className="text-sm font-medium text-slate-500 hover:text-slate-900"
            >
              ← Back to {invoiceLabel}
            </Link>

            <h1 className="mt-4 text-3xl font-bold text-slate-900">
              Edit Invoice {invoice.invoice_number}
            </h1>

            <p className="mt-2 text-slate-500">
              This invoice has not been sent yet. Update the details and line
              items; the totals are recalculated when you save. The invoice
              number and public link stay the same.
            </p>
          </div>

          {query.error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">
              {query.error}
            </div>
          )}

          {capError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">
              {capError} Please reload before saving.
            </div>
          )}

          {itemsResult.error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">
              The line items for this invoice could not be loaded. Please
              reload before saving.
            </div>
          )}

          <form action={updateInvoice} className="space-y-6">
            <input type="hidden" name="invoice_id" value={invoice.id} />

            <InvoiceFormFields
              lockSource
              contracts={
                contract
                  ? [
                      {
                        id: contract.id,
                        label:
                          contract.contract_number ||
                          contract.title ||
                          "Signed contract",
                      },
                    ]
                  : []
              }
              quotes={
                quote
                  ? [
                      {
                        id: quote.id,
                        label:
                          quote.quote_number ||
                          quote.title ||
                          "Linked quote",
                      },
                    ]
                  : []
              }
              clients={
                client ? [{ id: client.id, label: clientLabel }] : []
              }
              jobs={job ? [{ id: job.id, label: jobLabel }] : []}
              defaults={{
                contractId: invoice.contract_id || "",
                quoteId: invoice.quote_id || "",
                clientId: invoice.client_id || "",
                jobId: invoice.job_id || "",
                invoiceType: invoice.invoice_type || "Interim",
                title: invoice.title || "",
                invoiceDate: invoice.invoice_date || "",
                dueDate: invoice.due_date || "",
                description: invoice.description || "",
                customerMessage: invoice.customer_message || "",
                paymentTerms: invoice.payment_terms || "",
                internalNotes: invoice.internal_notes || "",
              }}
              itemsProps={{
                defaultItems,
                defaultDescription: invoice.title || "",
                defaultVatEnabled: Boolean(invoice.vat_enabled),
                defaultVatRate: Number(invoice.vat_rate ?? 0) || 20,
                maxAmount: cap ? cap.remaining : undefined,
                itemsBanner: {
                  title: "Editing an unsent invoice",
                  body: "Saving replaces the lines below and recalculates the totals. Payments are not affected.",
                },
              }}
            />

            <div className="flex justify-end gap-3">
              <Link
                href={`/invoices/${invoice.id}`}
                className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </Link>

              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Save changes
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
