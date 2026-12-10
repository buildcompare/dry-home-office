"use server";

import { requireOfficeOwner } from "@/lib/staff-auth";

import { createClient } from "@/lib/supabase/server";
import { calculateInvoiceTotals, insertInvoiceWithItems } from "@/lib/invoice-create";
import { applyInvoicePayment } from "@/lib/invoice-payment";
import {
  invoiceEditBlockReason,
  loadInvoiceBalanceCap,
} from "@/lib/invoice-edit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

type InvoiceItem = {
  description?: string;
  quantity?: number | string;
  unit?: string;
  unit_price?: number | string;
  item_type?: string;
};

function money(value: number) {
  return Math.round(
    (value + Number.EPSILON) * 100
  ) / 100;
}

function toPence(value: number) {
  return Math.round(
    money(value) * 100
  );
}

function invoiceRowTotal(invoice: {
  amount?: number | string | null;
  subtotal?: number | string | null;
  vat_amount?: number | string | null;
}) {
  const amount =
    Number(
      invoice.amount ?? 0
    );

  if (
    Number.isFinite(amount) &&
    amount > 0
  ) {
    return money(amount);
  }

  const subtotal =
    Number(
      invoice.subtotal ?? 0
    );

  const vatAmount =
    Number(
      invoice.vat_amount ?? 0
    );

  return money(
    (
      Number.isFinite(subtotal)
        ? subtotal
        : 0
    ) +
      (
        Number.isFinite(vatAmount)
          ? vatAmount
          : 0
      )
  );
}

/* =========================================================
   CREATE INVOICE
   ========================================================= */

export async function addInvoice(
  formData: FormData
) {
  await requireOfficeOwner();

  const supabase =
    await createClient();

  let contractId =
    String(
      formData.get(
        "contract_id"
      ) ?? ""
    ).trim() || null;

  let clientId =
    String(
      formData.get(
        "client_id"
      ) ?? ""
    ).trim() || null;

  let jobId =
    String(
      formData.get(
        "job_id"
      ) ?? ""
    ).trim() || null;

  let quoteId =
    String(
      formData.get(
        "quote_id"
      ) ?? ""
    ).trim() || null;

  const invoiceType =
    String(
      formData.get(
        "invoice_type"
      ) ?? ""
    ).trim() ||
    "Interim";

  const title =
    String(
      formData.get(
        "title"
      ) ?? ""
    ).trim() ||
    "Invoice";

  const description =
    String(
      formData.get(
        "description"
      ) ?? ""
    ).trim() ||
    null;

  const invoiceDate =
    String(
      formData.get(
        "invoice_date"
      ) ?? ""
    ).trim() ||
    null;

  const dueDate =
    String(
      formData.get(
        "due_date"
      ) ?? ""
    ).trim() ||
    null;

  const customerMessage =
    String(
      formData.get(
        "customer_message"
      ) ?? ""
    ).trim() ||
    null;

  const paymentTerms =
    String(
      formData.get(
        "payment_terms"
      ) ?? ""
    ).trim() ||
    null;

  const internalNotes =
    String(
      formData.get(
        "internal_notes"
      ) ?? ""
    ).trim() ||
    null;

  const vatEnabledValue =
    String(
      formData.get(
        "vat_enabled"
      ) ?? ""
    ).toLowerCase();

  const vatEnabled =
    vatEnabledValue === "true" ||
    vatEnabledValue === "on" ||
    vatEnabledValue === "1";

  const vatRateRaw =
    Number(
      formData.get(
        "vat_rate"
      ) ?? 20
    );

  const vatRate =
    Number.isFinite(
      vatRateRaw
    )
      ? vatRateRaw
      : 20;

  /* =======================================================
     READ INVOICE ITEMS
     ======================================================= */

  let items: InvoiceItem[] = [];

  try {
    const itemsJson =
      String(
        formData.get(
          "items"
        ) ?? "[]"
      );

    const parsed =
      JSON.parse(
        itemsJson
      );

    if (
      Array.isArray(
        parsed
      )
    ) {
      items =
        parsed;
    }
  } catch {
    throw new Error(
      "The invoice items could not be read."
    );
  }

  const cleanedItems =
    items
      .map(
        (
          item
        ) => {
          const quantity =
            Number(
              item.quantity ??
                0
            );

          const unitPrice =
            Number(
              item.unit_price ??
                0
            );

          return {
            description:
              String(
                item.description ??
                  ""
              ).trim(),

            quantity:
              Number.isFinite(
                quantity
              )
                ? quantity
                : 0,

            unit:
              String(
                item.unit ??
                  ""
              ).trim() ||
              "item",

            unit_price:
              Number.isFinite(
                unitPrice
              )
                ? unitPrice
                : 0,

            item_type:
              String(
                item.item_type ??
                  ""
              ).trim() ||
              "Labour",
          };
        }
      )
      .filter(
        (
          item
        ) =>
          item.description !==
            "" ||
          item.unit_price !==
            0
      );

  if (
    cleanedItems.length ===
    0
  ) {
    throw new Error(
      "Please add at least one invoice item."
    );
  }

  /* =======================================================
     CONTRACT SOURCE
     ======================================================= */

  if (
    contractId
  ) {
    const {
      data: contract,
      error:
        contractError,
    } =
      await supabase
        .from(
          "contracts"
        )
        .select(`
          id,
          client_id,
          job_id,
          quote_id,
          amount,
          status
        `)
        .eq(
          "id",
          contractId
        )
        .single();

    if (
      contractError ||
      !contract
    ) {
      throw new Error(
        "The linked contract could not be found."
      );
    }

    if (
      contract.status !==
      "Signed"
    ) {
      throw new Error(
        "Invoices can only be created from a signed contract."
      );
    }

    clientId =
      contract.client_id ??
      clientId;

    jobId =
      contract.job_id ??
      jobId;

    quoteId =
      contract.quote_id ??
      quoteId;
  }

  /* =======================================================
     QUOTE SOURCE
     ======================================================= */

  let sourceQuote:
    | {
        id: string;
        client_id:
          | string
          | null;
        job_id:
          | string
          | null;
        amount:
          | number
          | string
          | null;
        status: string;
      }
    | null = null;

  if (
    quoteId
  ) {
    const {
      data: quote,
      error:
        quoteError,
    } =
      await supabase
        .from(
          "quotes"
        )
        .select(`
          id,
          client_id,
          job_id,
          amount,
          status
        `)
        .eq(
          "id",
          quoteId
        )
        .single();

    if (
      quoteError ||
      !quote
    ) {
      throw new Error(
        "The linked quote could not be found."
      );
    }

    sourceQuote =
      quote;

    clientId =
      quote.client_id ??
      clientId;

    jobId =
      quote.job_id ??
      jobId;
  }

  /* Job-only invoice (no quote or contract): take the client from the job. */
  if (
    jobId &&
    !clientId
  ) {
    const {
      data: job,
    } =
      await supabase
        .from(
          "jobs"
        )
        .select(
          "id, client_id"
        )
        .eq(
          "id",
          jobId
        )
        .maybeSingle();

    clientId =
      job?.client_id ??
      clientId;
  }

  if (
    !clientId
  ) {
    throw new Error(
      "A client must be linked to the invoice."
    );
  }

  /* =======================================================
     CALCULATE INVOICE TOTAL
     ======================================================= */

  const {
    subtotal,
    total,
  } =
    calculateInvoiceTotals(
      cleanedItems,
      vatEnabled,
      vatRate
    );

  if (
    subtotal <= 0
  ) {
    throw new Error(
      "The invoice amount must be greater than £0."
    );
  }

  /* =======================================================
     APPROVED JOB VALUE

     Accepted quote
     +
     Accepted variations
     =
     Approved job value
     ======================================================= */

  if (
    quoteId &&
    sourceQuote
  ) {
    const quoteTotal =
      money(
        Number(
          sourceQuote.amount ??
            0
        )
      );

    if (
      quoteTotal <= 0
    ) {
      throw new Error(
        "The linked quote does not have a valid total."
      );
    }

    let acceptedVariationValue =
      0;

    if (
      jobId
    ) {
      const {
        data:
          acceptedVariations,
        error:
          variationsError,
      } =
        await supabase
          .from(
            "variations"
          )
          .select(`
            id,
            quote_id,
            amount,
            status
          `)
          .eq(
            "job_id",
            jobId
          )
          .eq(
            "status",
            "Accepted"
          );

      if (
        variationsError
      ) {
        throw new Error(
          "Unable to calculate the accepted variation value."
        );
      }

      acceptedVariationValue =
        money(
          (
            acceptedVariations ??
            []
          )
            .filter(
              (
                variation
              ) =>
                !variation.quote_id ||
                variation.quote_id ===
                  quoteId
            )
            .reduce(
              (
                sum,
                variation
              ) =>
                sum +
                Number(
                  variation.amount ??
                    0
                ),
              0
            )
        );
    }

    const approvedJobValue =
      money(
        quoteTotal +
          acceptedVariationValue
      );

    /* =====================================================
       ALL EXISTING JOB INVOICES

       Once we have a job, the financial cap belongs to the
       job rather than to an individual variation.
       ===================================================== */

    let previousInvoices:
      {
        id: string;
        amount:
          | number
          | string
          | null;
        subtotal:
          | number
          | string
          | null;
        vat_amount:
          | number
          | string
          | null;
        status: string;
      }[] = [];

    if (
      jobId
    ) {
      const {
        data:
          jobInvoices,
        error:
          previousInvoicesError,
      } =
        await supabase
          .from(
            "invoices"
          )
          .select(`
            id,
            amount,
            subtotal,
            vat_amount,
            status
          `)
          .eq(
            "job_id",
            jobId
          )
          .neq(
            "status",
            "Cancelled"
          );

      if (
        previousInvoicesError
      ) {
        throw new Error(
          "Unable to calculate the amount already invoiced."
        );
      }

      previousInvoices =
        jobInvoices ??
        [];
    } else {
      const {
        data:
          quoteInvoices,
        error:
          previousInvoicesError,
      } =
        await supabase
          .from(
            "invoices"
          )
          .select(`
            id,
            amount,
            subtotal,
            vat_amount,
            status
          `)
          .eq(
            "quote_id",
            quoteId
          )
          .neq(
            "status",
            "Cancelled"
          );

      if (
        previousInvoicesError
      ) {
        throw new Error(
          "Unable to calculate the amount already invoiced."
        );
      }

      previousInvoices =
        quoteInvoices ??
        [];
    }

    const alreadyInvoiced =
      money(
        previousInvoices.reduce(
          (
            sum,
            invoice
          ) =>
            sum +
            invoiceRowTotal(
              invoice
            ),
          0
        )
      );

    const remainingBalance =
      money(
        Math.max(
          0,
          approvedJobValue -
            alreadyInvoiced
        )
      );

    if (
      toPence(
        total
      ) >
      toPence(
        remainingBalance
      )
    ) {
      throw new Error(
        `This invoice cannot exceed the remaining approved job balance of £${remainingBalance.toFixed(
          2
        )}.`
      );
    }
  }

  /* =======================================================
     CONTRACT ONLY

     This is retained for contracts that are not linked to
     an accepted quotation.
     ======================================================= */

  else if (
    contractId
  ) {
    const {
      data: contract,
      error:
        contractError,
    } =
      await supabase
        .from(
          "contracts"
        )
        .select(
          "id, amount"
        )
        .eq(
          "id",
          contractId
        )
        .single();

    if (
      contractError ||
      !contract
    ) {
      throw new Error(
        "Unable to calculate the contract balance."
      );
    }

    const contractTotal =
      money(
        Number(
          contract.amount ??
            0
        )
      );

    if (
      contractTotal >
      0
    ) {
      const {
        data:
          previousInvoices,
        error:
          previousInvoicesError,
      } =
        await supabase
          .from(
            "invoices"
          )
          .select(`
            id,
            amount,
            subtotal,
            vat_amount,
            status
          `)
          .eq(
            "contract_id",
            contractId
          )
          .neq(
            "status",
            "Cancelled"
          );

      if (
        previousInvoicesError
      ) {
        throw new Error(
          "Unable to calculate the amount already invoiced."
        );
      }

      const alreadyInvoiced =
        money(
          (
            previousInvoices ??
            []
          ).reduce(
            (
              sum,
              invoice
            ) =>
              sum +
              invoiceRowTotal(
                invoice
              ),
            0
          )
        );

      const remainingBalance =
        money(
          Math.max(
            0,
            contractTotal -
              alreadyInvoiced
          )
        );

      if (
        toPence(
          total
        ) >
        toPence(
          remainingBalance
        )
      ) {
        throw new Error(
          `This invoice cannot exceed the remaining contract balance of £${remainingBalance.toFixed(
            2
          )}.`
        );
      }
    }
  }

  /* =======================================================
     INSERT INVOICE + ITEMS
     Shared with the Book Survey flow.
     ======================================================= */

  const invoice =
    await insertInvoiceWithItems(
      supabase,
      {
        clientId,
        jobId,
        quoteId,
        contractId,
        invoiceType,
        title,
        description,
        invoiceDate,
        dueDate,
        customerMessage,
        paymentTerms,
        internalNotes,
        vatEnabled,
        vatRate,
      },
      cleanedItems
    );

  /* =======================================================
     REFRESH
     ======================================================= */

  revalidatePath(
    "/invoices"
  );

  if (
    quoteId
  ) {
    revalidatePath(
      `/quotes/${quoteId}`
    );
  }

  if (
    contractId
  ) {
    revalidatePath(
      `/contracts/${contractId}`
    );
  }

  if (
    clientId
  ) {
    revalidatePath(
      `/clients/${clientId}`
    );
  }

  if (
    jobId
  ) {
    revalidatePath(
      `/jobs/${jobId}`
    );
  }

  redirect(
    `/invoices/${invoice.id}`
  );
}

/* =========================================================
   UPDATE INVOICE
   Edits an invoice that has not been sent. It keeps the id,
   invoice number, public token, status, links and payments;
   only the details, line items and totals change.
   ========================================================= */

export async function updateInvoice(
  formData: FormData
) {
  await requireOfficeOwner();

  const supabase =
    await createClient();

  const invoiceId =
    String(
      formData.get("invoice_id") ?? ""
    ).trim();

  if (!invoiceId) {
    redirect(
      "/invoices?error=Unable%20to%20find%20the%20invoice"
    );
  }

  const back = `/invoices/${invoiceId}/edit`;

  const fail = (
    message: string
  ): never =>
    redirect(
      `${back}?error=${encodeURIComponent(
        message
      )}`
    );

  /* =======================================================
     LOAD THE INVOICE AND REFUSE IF IT HAS BEEN SENT
     ======================================================= */

  const { data: original, error: loadError } =
    await supabase
      .from("invoices")
      .select(`
        id,
        invoice_number,
        public_token,
        client_id,
        job_id,
        quote_id,
        contract_id,
        invoice_type,
        title,
        description,
        invoice_date,
        due_date,
        status,
        subtotal,
        vat_enabled,
        vat_rate,
        vat_amount,
        amount,
        amount_paid,
        customer_message,
        payment_terms,
        internal_notes,
        sent_at,
        sent_to,
        viewed_at,
        paid_at
      `)
      .eq("id", invoiceId)
      .maybeSingle();

  if (loadError || !original) {
    console.error(
      "Invoice edit load error:",
      loadError
    );

    redirect(
      "/invoices?error=Unable%20to%20find%20the%20invoice"
    );
  }

  const { count: paymentCount, error: paymentsError } =
    await supabase
      .from("invoice_payments")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("invoice_id", invoiceId);

  if (paymentsError) {
    console.error(
      "Invoice edit payments check error:",
      paymentsError
    );

    fail(
      "The invoice's payments could not be checked, so nothing was changed."
    );
  }

  const blockReason =
    invoiceEditBlockReason(
      original!,
      paymentCount ?? 0
    );

  if (blockReason) {
    redirect(
      `/invoices/${invoiceId}?error=${encodeURIComponent(
        blockReason
      )}`
    );
  }

  /* =======================================================
     READ THE FORM
     The client, job, quote and contract links are never read
     from the form: they stay exactly as the invoice has them.
     ======================================================= */

  const text = (name: string) =>
    String(
      formData.get(name) ?? ""
    ).trim();

  const invoiceType =
    text("invoice_type") ||
    original!.invoice_type ||
    "Interim";

  const title =
    text("title") || "Invoice";

  const description =
    text("description") || null;

  const invoiceDate =
    text("invoice_date") || null;

  const dueDate =
    text("due_date") || null;

  const customerMessage =
    text("customer_message") || null;

  const paymentTerms =
    text("payment_terms") || null;

  const internalNotes =
    text("internal_notes") || null;

  const vatEnabledValue =
    text("vat_enabled").toLowerCase();

  const vatEnabled =
    vatEnabledValue === "true" ||
    vatEnabledValue === "on" ||
    vatEnabledValue === "1";

  const vatRateRaw = Number(
    formData.get("vat_rate") ?? 20
  );

  const vatRate = Number.isFinite(
    vatRateRaw
  )
    ? vatRateRaw
    : 20;

  let items: InvoiceItem[] = [];

  try {
    const parsed = JSON.parse(
      String(
        formData.get("items") ?? "[]"
      )
    );

    if (Array.isArray(parsed)) {
      items = parsed;
    }
  } catch {
    fail(
      "The invoice items could not be read."
    );
  }

  const cleanedItems = items
    .map((item) => {
      const quantity = Number(
        item.quantity ?? 0
      );

      const unitPrice = Number(
        item.unit_price ?? 0
      );

      return {
        description: String(
          item.description ?? ""
        ).trim(),
        quantity: Number.isFinite(
          quantity
        )
          ? quantity
          : 0,
        unit:
          String(
            item.unit ?? ""
          ).trim() || "item",
        unit_price: Number.isFinite(
          unitPrice
        )
          ? unitPrice
          : 0,
        item_type:
          String(
            item.item_type ?? ""
          ).trim() || "Labour",
      };
    })
    .filter(
      (item) =>
        item.description !== "" ||
        item.unit_price !== 0
    );

  if (cleanedItems.length === 0) {
    fail(
      "Please add at least one invoice item."
    );
  }

  /* =======================================================
     TOTALS (same maths as addInvoice)
     ======================================================= */

  const { subtotal, vatAmount, total } =
    calculateInvoiceTotals(
      cleanedItems,
      vatEnabled,
      vatRate
    );

  if (subtotal <= 0) {
    fail(
      "The invoice amount must be greater than £0."
    );
  }

  /* =======================================================
     SAME CEILING AS A NEW INVOICE
     Approved job value (or contract balance) minus every
     other invoice, leaving this invoice out of the sum.
     ======================================================= */

  let cap = null as Awaited<
    ReturnType<
      typeof loadInvoiceBalanceCap
    >
  >;

  try {
    cap = await loadInvoiceBalanceCap(
      supabase,
      original!
    );
  } catch (error) {
    fail(
      error instanceof Error
        ? error.message
        : "Unable to check the remaining balance."
    );
  }

  if (
    cap &&
    toPence(total) >
      toPence(cap.remaining)
  ) {
    fail(
      cap.kind === "job"
        ? `This invoice cannot exceed the remaining approved job balance of £${cap.remaining.toFixed(
            2
          )}.`
        : `This invoice cannot exceed the remaining contract balance of £${cap.remaining.toFixed(
            2
          )}.`
    );
  }

  /* =======================================================
     SAVE
     1. Update the invoice row, only if it is still an unsent
        Draft (guards against a send happening meanwhile).
     2. Replace the line items.
     If the items cannot be replaced, put everything back.
     ======================================================= */

  const { data: oldItems, error: oldItemsError } =
    await supabase
      .from("invoice_items")
      .select("*")
      .eq("invoice_id", invoiceId);

  if (oldItemsError) {
    console.error(
      "Invoice edit items load error:",
      oldItemsError
    );

    fail(
      "The current line items could not be loaded, so nothing was changed."
    );
  }

  const { data: updatedRows, error: updateError } =
    await supabase
      .from("invoices")
      .update({
        invoice_type: invoiceType,
        title,
        description,
        invoice_date: invoiceDate,
        due_date: dueDate,
        subtotal,
        vat_enabled: vatEnabled,
        vat_rate: vatEnabled
          ? vatRate
          : 0,
        vat_amount: vatAmount,
        amount: total,
        customer_message:
          customerMessage,
        payment_terms: paymentTerms,
        internal_notes: internalNotes,
      })
      .eq("id", invoiceId)
      .eq("status", "Draft")
      .is("sent_at", null)
      .select("id");

  if (updateError) {
    console.error(
      "Invoice edit update error:",
      updateError
    );

    fail(
      updateError.message ||
        "The invoice could not be saved."
    );
  }

  if (
    !updatedRows ||
    updatedRows.length === 0
  ) {
    redirect(
      `/invoices/${invoiceId}?error=${encodeURIComponent(
        "This invoice has already been sent and can no longer be edited."
      )}`
    );
  }

  async function restoreOriginal() {
    const { error: headerRestoreError } =
      await supabase
        .from("invoices")
        .update({
          invoice_type:
            original!.invoice_type,
          title: original!.title,
          description:
            original!.description,
          invoice_date:
            original!.invoice_date,
          due_date:
            original!.due_date,
          subtotal:
            original!.subtotal,
          vat_enabled:
            original!.vat_enabled,
          vat_rate:
            original!.vat_rate,
          vat_amount:
            original!.vat_amount,
          amount: original!.amount,
          customer_message:
            original!
              .customer_message,
          payment_terms:
            original!.payment_terms,
          internal_notes:
            original!.internal_notes,
        })
        .eq("id", invoiceId);

    if (headerRestoreError) {
      console.error(
        "Invoice edit restore error:",
        headerRestoreError
      );
    }

    await supabase
      .from("invoice_items")
      .delete()
      .eq("invoice_id", invoiceId);

    if (
      oldItems &&
      oldItems.length > 0
    ) {
      const { error: itemsRestoreError } =
        await supabase
          .from("invoice_items")
          .insert(oldItems);

      if (itemsRestoreError) {
        console.error(
          "Invoice edit items restore error:",
          itemsRestoreError
        );
      }
    }
  }

  const { error: deleteError } =
    await supabase
      .from("invoice_items")
      .delete()
      .eq("invoice_id", invoiceId);

  if (deleteError) {
    console.error(
      "Invoice edit items delete error:",
      deleteError
    );

    await restoreOriginal();

    fail(
      "The line items could not be replaced, so nothing was changed."
    );
  }

  const { error: insertError } =
    await supabase
      .from("invoice_items")
      .insert(
        cleanedItems.map(
          (item, index) => ({
            invoice_id: invoiceId,
            description:
              item.description,
            quantity: item.quantity,
            unit: item.unit,
            unit_price:
              item.unit_price,
            item_type: item.item_type,
            sort_order: index,
          })
        )
      );

  if (insertError) {
    console.error(
      "Invoice edit items insert error:",
      insertError
    );

    await restoreOriginal();

    fail(
      "The line items could not be saved, so nothing was changed."
    );
  }

  /* =======================================================
     REFRESH
     ======================================================= */

  revalidatePath("/invoices");
  revalidatePath(
    `/invoices/${invoiceId}`
  );

  for (const [path, id] of [
    ["quotes", original!.quote_id],
    ["contracts", original!.contract_id],
    ["clients", original!.client_id],
    ["jobs", original!.job_id],
  ] as const) {
    if (id) {
      revalidatePath(
        `/${path}/${id}`
      );
    }
  }

  redirect(
    `/invoices/${invoiceId}?updated=1`
  );
}

/* =========================================================
   RECORD INVOICE PAYMENT
   ========================================================= */

export async function recordInvoicePayment(
  formData: FormData
) {
  await requireOfficeOwner();

  const supabase =
    await createClient();

  const invoiceId =
    String(
      formData.get(
        "invoice_id"
      ) ?? ""
    ).trim();

  const paymentAmountRaw =
    Number(
      formData.get(
        "payment_amount"
      ) ?? 0
    );

  const paymentDate =
    String(
      formData.get(
        "payment_date"
      ) ?? ""
    ).trim();

  const paymentMethod =
    String(
      formData.get(
        "payment_method"
      ) ?? ""
    ).trim() ||
    null;

  const paymentReference =
    String(
      formData.get(
        "payment_reference"
      ) ?? ""
    ).trim() ||
    null;

  const paymentNotes =
    String(
      formData.get(
        "payment_notes"
      ) ?? ""
    ).trim() ||
    null;

  if (
    !invoiceId
  ) {
    throw new Error(
      "Invoice ID is missing."
    );
  }

  if (
    !Number.isFinite(
      paymentAmountRaw
    ) ||
    paymentAmountRaw <=
      0
  ) {
    throw new Error(
      "Payment amount must be greater than £0."
    );
  }

  const paymentAmount =
    money(
      paymentAmountRaw
    );

  /* =======================================================
     RECORD PAYMENT + UPDATE INVOICE
     Shared with the Surveys "Mark paid" action.
     ======================================================= */

  const invoice =
    await applyInvoicePayment(
      supabase,
      {
        invoiceId,
        paymentAmount,
        paymentDate,
        paymentMethod,
        paymentReference,
        paymentNotes,
      }
    );

  /* =======================================================
     REFRESH PAGES
     ======================================================= */

  revalidatePath(
    "/invoices"
  );

  revalidatePath(
    `/invoices/${invoiceId}`
  );

  if (
    invoice.client_id
  ) {
    revalidatePath(
      `/clients/${invoice.client_id}`
    );
  }

  if (
    invoice.job_id
  ) {
    revalidatePath(
      `/jobs/${invoice.job_id}`
    );
  }

  if (
    invoice.quote_id
  ) {
    revalidatePath(
      `/quotes/${invoice.quote_id}`
    );
  }

  if (
    invoice.contract_id
  ) {
    revalidatePath(
      `/contracts/${invoice.contract_id}`
    );
  }

  redirect(
    `/invoices/${invoiceId}`
  );
}