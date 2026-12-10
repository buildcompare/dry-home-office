/* Editing an unsent invoice. Run: npx tsx src/lib/invoice-edit.test.ts */
import assert from "node:assert/strict";
import {
  canEditInvoice,
  invoiceEditBlockReason,
  loadInvoiceBalanceCap,
} from "./invoice-edit";

/* ---------- which invoices can be edited ---------- */

assert.equal(canEditInvoice({ status: "Draft" }), true);
assert.equal(
  canEditInvoice({
    status: "Draft",
    sent_at: null,
    sent_to: null,
    viewed_at: null,
    paid_at: null,
    amount_paid: 0,
  }),
  true
);

for (const status of [
  "Sent",
  "Viewed",
  "Part Paid",
  "Paid",
  "Overdue",
  "Cancelled",
]) {
  assert.equal(canEditInvoice({ status }), false, `${status} must be locked`);
  assert.match(invoiceEditBlockReason({ status }) ?? "", /can no longer be edited/);
}

// A Draft that has a sent stamp, a view, a payment or a payment row is locked.
assert.equal(
  canEditInvoice({ status: "Draft", sent_at: "2026-12-01T10:00:00Z" }),
  false
);
assert.equal(canEditInvoice({ status: "Draft", sent_to: "a@b.co" }), false);
assert.equal(
  canEditInvoice({ status: "Draft", viewed_at: "2026-12-01T10:00:00Z" }),
  false
);
assert.equal(canEditInvoice({ status: "Draft", amount_paid: "50" }), false);
assert.equal(
  canEditInvoice({ status: "Draft", paid_at: "2026-12-01T10:00:00Z" }),
  false
);
assert.equal(canEditInvoice({ status: "Draft" }, 1), false);
assert.equal(canEditInvoice({ status: null }), false);

/* ---------- ceiling leaves the edited invoice out ---------- */

type Row = Record<string, unknown>;

function fakeSupabase(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      let single = false;

      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push((row) => row[column] === value);
          return builder;
        },
        neq: (column: string, value: unknown) => {
          filters.push((row) => row[column] !== value);
          return builder;
        },
        single: () => {
          single = true;
          return builder;
        },
        then: (resolve: (value: unknown) => unknown) => {
          const rows = (tables[table] ?? []).filter((row) =>
            filters.every((filter) => filter(row))
          );

          return resolve(
            single
              ? { data: rows[0] ?? null, error: rows[0] ? null : { message: "none" } }
              : { data: rows, error: null }
          );
        },
      };

      return builder;
    },
  } as never;
}

async function run() {
  const supabase = fakeSupabase({
    quotes: [{ id: "q1", amount: 1000 }],
    variations: [
      { id: "v1", quote_id: null, amount: 200, status: "Accepted", job_id: "j1" },
      { id: "v2", quote_id: "other", amount: 999, status: "Accepted", job_id: "j1" },
    ],
    invoices: [
      // The invoice being edited: must not count against itself.
      { id: "edit", job_id: "j1", status: "Draft", amount: 300 },
      { id: "dep", job_id: "j1", status: "Paid", amount: 250 },
      { id: "gone", job_id: "j1", status: "Cancelled", amount: 400 },
    ],
  });

  const cap = await loadInvoiceBalanceCap(supabase, {
    id: "edit",
    quote_id: "q1",
    contract_id: null,
    job_id: "j1",
  });

  assert.deepEqual(cap, {
    kind: "job",
    approved: 1200,
    alreadyInvoiced: 250,
    remaining: 950,
  });

  const contractCap = await loadInvoiceBalanceCap(
    fakeSupabase({
      contracts: [{ id: "c1", amount: 500 }],
      invoices: [
        { id: "edit", contract_id: "c1", status: "Draft", amount: 100 },
        { id: "a", contract_id: "c1", status: "Sent", amount: 125.5 },
      ],
    }),
    { id: "edit", quote_id: null, contract_id: "c1", job_id: null }
  );

  assert.deepEqual(contractCap, {
    kind: "contract",
    approved: 500,
    alreadyInvoiced: 125.5,
    remaining: 374.5,
  });

  // No quote or contract: no ceiling.
  assert.equal(
    await loadInvoiceBalanceCap(fakeSupabase({}), {
      id: "edit",
      quote_id: null,
      contract_id: null,
      job_id: "j1",
    }),
    null
  );

  console.log("invoice-edit tests passed");
}

run();
