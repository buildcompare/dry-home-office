/*
 * The invoice form body shared by New Invoice and Edit Invoice: source,
 * details, line items, and customer & payment. Field names are the same
 * in both, so addInvoice and updateInvoice read them identically.
 */

import InvoiceForm from "@/components/InvoiceForm";

export type InvoiceFormOption = {
  id: string;
  label: string;
};

export type InvoiceFormDefaults = {
  contractId: string;
  quoteId: string;
  clientId: string;
  jobId: string;
  invoiceType: string;
  title: string;
  invoiceDate: string;
  dueDate: string;
  description: string;
  customerMessage: string;
  paymentTerms: string;
  internalNotes: string;
};

type InvoiceFormFieldsProps = {
  contracts: InvoiceFormOption[];
  quotes: InvoiceFormOption[];
  clients: InvoiceFormOption[];
  jobs: InvoiceFormOption[];
  defaults: InvoiceFormDefaults;
  itemsProps: React.ComponentProps<typeof InvoiceForm>;
  /*
   * Edit Invoice: contract, quote, client and job are shown but cannot
   * be changed, because the approved job balance was checked against them.
   */
  lockSource?: boolean;
};

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500";

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export default function InvoiceFormFields({
  contracts,
  quotes,
  clients,
  jobs,
  defaults,
  itemsProps,
  lockSource = false,
}: InvoiceFormFieldsProps) {
  return (
    <>
      {/* =================================================
          SOURCE
          ================================================= */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Invoice Source
        </h2>

        {lockSource && (
          <p className="mb-4 text-sm text-slate-500">
            The contract, quote, client and job cannot be changed once an
            invoice has been created.
          </p>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="contract_id" className={labelClass}>
              Contract
            </label>

            <select
              id="contract_id"
              name="contract_id"
              defaultValue={defaults.contractId}
              disabled={lockSource}
              className={selectClass}
            >
              <option value="">No contract</option>
              {contracts.map((contract) => (
                <option key={contract.id} value={contract.id}>
                  {contract.label}
                </option>
              ))}
            </select>

            {!lockSource && (
              <p className="mt-1 text-xs text-slate-500">
                Contracts are optional.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="quote_id" className={labelClass}>
              Accepted Quote
            </label>

            <select
              id="quote_id"
              name="quote_id"
              defaultValue={defaults.quoteId}
              disabled={lockSource}
              className={selectClass}
            >
              <option value="">No linked quote</option>
              {quotes.map((quote) => (
                <option key={quote.id} value={quote.id}>
                  {quote.label}
                </option>
              ))}
            </select>

            {!lockSource && (
              <p className="mt-1 text-xs text-slate-500">
                Quotes are optional. Leave this blank to invoice the job
                directly.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="client_id" className={labelClass}>
              Client
            </label>

            <select
              id="client_id"
              name="client_id"
              required
              defaultValue={defaults.clientId}
              disabled={lockSource}
              className={selectClass}
            >
              <option value="">Select client</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="job_id" className={labelClass}>
              Job
            </label>

            <select
              id="job_id"
              name="job_id"
              defaultValue={defaults.jobId}
              disabled={lockSource}
              className={selectClass}
            >
              <option value="">No linked job</option>
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* =================================================
          DETAILS
          ================================================= */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Invoice Details
        </h2>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="invoice_type" className={labelClass}>
              Invoice Type
            </label>

            <select
              id="invoice_type"
              name="invoice_type"
              defaultValue={defaults.invoiceType}
              className={selectClass}
            >
              <option value="Deposit">Deposit</option>
              <option value="Interim">Interim</option>
              <option value="Final">Final</option>
            </select>
          </div>

          <div>
            <label htmlFor="title" className={labelClass}>
              Invoice Title
            </label>

            <input
              spellCheck
              id="title"
              name="title"
              type="text"
              defaultValue={defaults.title}
              required
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="invoice_date" className={labelClass}>
              Invoice Date
            </label>

            <input
              spellCheck={false}
              id="invoice_date"
              name="invoice_date"
              type="date"
              defaultValue={defaults.invoiceDate}
              required
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="due_date" className={labelClass}>
              Due Date
            </label>

            <input
              spellCheck={false}
              id="due_date"
              name="due_date"
              type="date"
              defaultValue={defaults.dueDate}
              className={inputClass}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="description" className={labelClass}>
              Description
            </label>

            <textarea
              spellCheck
              id="description"
              name="description"
              rows={4}
              defaultValue={defaults.description}
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* =================================================
          LINE ITEMS
          ================================================= */}
      <InvoiceForm {...itemsProps} />

      {/* =================================================
          CUSTOMER & PAYMENT
          ================================================= */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Customer & Payment
        </h2>

        <div className="space-y-5">
          <div>
            <label htmlFor="customer_message" className={labelClass}>
              Customer Message
            </label>

            <textarea
              spellCheck
              id="customer_message"
              name="customer_message"
              rows={3}
              defaultValue={defaults.customerMessage}
              placeholder="Optional message shown to the customer."
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="payment_terms" className={labelClass}>
              Payment Terms
            </label>

            <textarea
              spellCheck
              id="payment_terms"
              name="payment_terms"
              rows={3}
              defaultValue={defaults.paymentTerms}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="internal_notes" className={labelClass}>
              Internal Notes
            </label>

            <textarea
              spellCheck
              id="internal_notes"
              name="internal_notes"
              rows={3}
              defaultValue={defaults.internalNotes}
              placeholder="These notes are for DryHome Office only."
              className={inputClass}
            />
          </div>
        </div>
      </div>
    </>
  );
}
