import path from "path";
import { readFile } from "fs/promises";
import { fileURLToPath } from "url";
import React from "react";
import { Font, renderToBuffer, type DocumentProps } from "@react-pdf/renderer";

import GuaranteePdfDocument from "@/components/GuaranteePdfDocument";
import { loadClientSecondaryEmail } from "@/lib/client-secondary-email";
import {
  buildGuaranteeCertificate,
  formatPropertyAddress,
  type GuaranteeCertificate,
} from "@/lib/guarantee-certificate";
import { loadPdfLogoDataUri } from "@/lib/pdf-logo";
import type { createClient } from "@/lib/supabase/server";

/*
 * Builds the guarantee PDF. Used by both the download route
 * (/guarantees/[id]/pdf) and the email attachment
 * (/guarantees/[id]/send) so they always render identically.
 */

type Address = {
  address_line_1?: string | null;
  address_line_2?: string | null;
  town?: string | null;
  county?: string | null;
  postcode?: string | null;
};

export type GuaranteePdfSource = {
  guarantee: {
    id?: string;
    guarantee_number: string;
    title?: string | null;
    guarantee_type?: string | null;
    issue_date?: string | null;
    expiry_date?: string | null;
    duration_years?: number | string | null;
    covered_works?: string | null;
    terms?: string | null;
    exclusions?: string | null;
    customer_message?: string | null;
    status?: string | null;
    viewed_at?: string | null;
    sent_at?: string | null;
  };
  client:
    | (Address & {
        display_name?: string | null;
        first_name?: string | null;
        last_name?: string | null;
        company_name?: string | null;
        email?: string | null;
        phone?: string | null;
      })
    | null
    | undefined;
  clientSecondaryEmail?: string | null;
  job:
    | (Address & {
        job_number?: string | null;
        title?: string | null;
        completion_date?: string | null;
      })
    | null
    | undefined;
  contract:
    | {
        contract_number?: string | null;
        quote_id?: string | null;
      }
    | null
    | undefined;
  invoice:
    | {
        invoice_number?: string | null;
        quote_id?: string | null;
        amount?: number | string | null;
        amount_paid?: number | string | null;
      }
    | null
    | undefined;
  quote?:
    | {
        quote_number?: string | null;
        quote_date?: string | null;
      }
    | null
    | undefined;
};

/* Columns the guarantee PDF needs, for a guarantees select. */
export const GUARANTEE_PDF_SELECT = `
  id,
  guarantee_number,
  client_id,
  guarantee_type,
  title,
  status,
  issue_date,
  duration_years,
  expiry_date,
  covered_works,
  terms,
  exclusions,
  customer_message,
  public_token,
  viewed_at,
  sent_at,
  clients (
    id,
    display_name,
    first_name,
    last_name,
    email,
    phone,
    company_name,
    address_line_1,
    address_line_2,
    town,
    county,
    postcode
  ),
  jobs (
    id,
    job_number,
    title,
    completion_date,
    address_line_1,
    address_line_2,
    town,
    county,
    postcode
  ),
  contracts (
    id,
    contract_number,
    quote_id
  ),
  invoices (
    id,
    invoice_number,
    quote_id,
    amount,
    amount_paid
  )
`;

/* The columns used before the certificate redesign (fallback). */
export const GUARANTEE_PDF_SELECT_BASIC = `
  id,
  guarantee_number,
  client_id,
  guarantee_type,
  title,
  status,
  issue_date,
  duration_years,
  expiry_date,
  covered_works,
  terms,
  exclusions,
  customer_message,
  public_token,
  clients (
    id,
    display_name,
    first_name,
    last_name,
    email,
    phone,
    company_name,
    address_line_1,
    address_line_2,
    town,
    county,
    postcode
  ),
  jobs (
    id,
    job_number,
    title,
    address_line_1,
    address_line_2,
    town,
    county,
    postcode
  )
`;

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

function single<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }

  return value ?? null;
}

/*
 * Loads everything the guarantee PDF needs (guarantee, client, job,
 * linked contract/invoice, quote, client secondary email).
 */
export async function loadGuaranteePdfSource(
  supabase: ServerSupabase,
  id: string
): Promise<GuaranteePdfSource | null> {
  return loadGuaranteeSource(supabase, "id", id);
}

/* Same, looked up by the customer's secure link token. */
export async function loadGuaranteePdfSourceByToken(
  supabase: ServerSupabase,
  token: string
): Promise<GuaranteePdfSource | null> {
  return loadGuaranteeSource(supabase, "public_token", token);
}

async function loadGuaranteeSource(
  supabase: ServerSupabase,
  column: "id" | "public_token",
  value: string
): Promise<GuaranteePdfSource | null> {
  let { data: guarantee, error } = await supabase
    .from("guarantees")
    .select(GUARANTEE_PDF_SELECT)
    .eq(column, value)
    .single();

  if (error) {
    /*
     * Optional certificate details (quotation, completion date, payment)
     * come from newer columns. If the database rejects them, load the
     * basic record instead so the certificate can still be produced.
     */
    console.error(
      "Unable to load full guarantee for PDF, retrying with basic columns:",
      error
    );

    ({ data: guarantee, error } = await supabase
      .from("guarantees")
      .select(GUARANTEE_PDF_SELECT_BASIC)
      .eq(column, value)
      .single());
  }

  if (error || !guarantee) {
    console.error("Unable to load guarantee for PDF:", error);

    return null;
  }

  const client = single(guarantee.clients);
  const job = single(guarantee.jobs);
  const contract = single(guarantee.contracts);
  const invoice = single(guarantee.invoices);

  const [clientSecondaryEmail, quote] = await Promise.all([
    loadClientSecondaryEmail(supabase, client?.id ?? guarantee.client_id),
    loadGuaranteeQuote(supabase, {
      quoteId: invoice?.quote_id || contract?.quote_id || null,
      jobId: job?.id ?? null,
    }),
  ]);

  return {
    guarantee,
    client,
    clientSecondaryEmail,
    job,
    contract,
    invoice,
    quote,
  };
}

/*
 * The quotation the works were done under: the one linked from the
 * invoice or contract, else the job's latest accepted quote. Read only,
 * and never fatal - the certificate just says "Not applicable".
 */
async function loadGuaranteeQuote(
  supabase: ServerSupabase,
  { quoteId, jobId }: { quoteId: string | null; jobId: string | null }
) {
  try {
    let query = supabase.from("quotes").select("quote_number, quote_date");

    if (quoteId) {
      query = query.eq("id", quoteId);
    } else if (jobId) {
      query = query
        .eq("job_id", jobId)
        .eq("status", "Accepted")
        .order("created_at", { ascending: false });
    } else {
      return null;
    }

    const { data, error } = await query.limit(1);

    if (error) {
      console.error("Unable to load the guarantee quotation:", error);

      return null;
    }

    return data?.[0] ?? null;
  } catch (error) {
    console.error("Unable to load the guarantee quotation:", error);

    return null;
  }
}

/* The record turned into the printed certificate (PDF and on screen). */
export function guaranteeCertificateFromSource({
  guarantee,
  client,
  job,
  invoice,
  quote,
}: GuaranteePdfSource): GuaranteeCertificate {
  const durationYears = Number(guarantee.duration_years ?? 0);

  const invoiceAmount = Number(invoice?.amount ?? 0);
  const invoicePaid = Number(invoice?.amount_paid ?? 0);

  return buildGuaranteeCertificate({
    guaranteeNumber: guarantee.guarantee_number,
    guaranteeType: guarantee.guarantee_type,
    title: guarantee.title,
    issueDate: guarantee.issue_date,
    expiryDate: guarantee.expiry_date,
    durationYears:
      Number.isFinite(durationYears) && durationYears > 0 ? durationYears : null,
    coveredWorks: guarantee.covered_works,
    terms: guarantee.terms,
    exclusions: guarantee.exclusions,
    customerMessage: guarantee.customer_message,
    clientName: guaranteeClientName(client),
    clientCompanyName: client?.company_name || null,
    propertyAddress:
      formatPropertyAddress(job) || formatPropertyAddress(client),
    quoteNumber: quote?.quote_number || null,
    quoteDate: quote?.quote_date || null,
    jobNumber: job?.job_number || null,
    jobTitle: job?.title || null,
    completionDate: job?.completion_date || null,
    paidInFull:
      invoice && invoiceAmount > 0 ? invoicePaid + 0.005 >= invoiceAmount : null,
  });
}

/* ---------- PDF fonts and logo ---------- */

let certificateFont: Promise<string> | null = null;

/*
 * Candidate folders for bundled public/ files. On Vercel the function's
 * working directory is the project root, but fall back to the folder of
 * this module and its parents in case that ever differs.
 */
function publicAssetCandidates(...segments: string[]) {
  const roots: string[] = [];

  const addWithParents = (start: string) => {
    let dir = start;

    for (let i = 0; i < 5; i += 1) {
      roots.push(dir);
      const parent = path.dirname(dir);

      if (parent === dir) {
        break;
      }

      dir = parent;
    }
  };

  if (process.cwd()) {
    addWithParents(process.cwd());
  }

  try {
    const moduleUrl = import.meta.url;

    if (moduleUrl && moduleUrl.startsWith("file:")) {
      addWithParents(path.dirname(fileURLToPath(moduleUrl)));
    }
  } catch {
    // Bundled without import.meta.url: use the working directory only.
  }

  return [...new Set(roots)]
    .filter((root) => root && root !== path.sep)
    .map((root) => path.join(/* turbopackIgnore: true */ root, "public", ...segments));
}

async function readPublicAsset(...segments: string[]) {
  let lastError: unknown = null;

  for (const candidate of publicAssetCandidates(...segments)) {
    try {
      return await readFile(candidate);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError ?? new Error(`Missing public/${segments.join("/")}`);
}

/*
 * The certificate is set in Carlito (bundled in public/fonts, a metric
 * match for Calibri). The font files are read into memory and registered
 * as data URIs, so rendering does not depend on the file still being
 * readable by path later. If the files cannot be read it falls back to the
 * built-in Helvetica so the PDF still renders.
 */
function loadCertificateFont(): Promise<string> {
  if (!certificateFont) {
    certificateFont = (async () => {
      try {
        const [regular, bold] = await Promise.all([
          readPublicAsset("fonts", "Carlito-Regular.ttf"),
          readPublicAsset("fonts", "Carlito-Bold.ttf"),
        ]);

        Font.register({
          family: "Carlito",
          fonts: [
            {
              src: `data:font/ttf;base64,${regular.toString("base64")}`,
              fontWeight: 400,
            },
            {
              src: `data:font/ttf;base64,${bold.toString("base64")}`,
              fontWeight: 700,
            },
          ],
        });

        return "Carlito";
      } catch (error) {
        console.error("Unable to load the certificate font:", error);

        return "Helvetica";
      }
    })();
  }

  return certificateFont;
}

async function loadCertificateLogoDataUri() {
  try {
    const logo = await readPublicAsset("dryhome-comfortaa-stacked-light.png");

    return `data:image/png;base64,${logo.toString("base64")}`;
  } catch (error) {
    console.error("Unable to load the certificate logo:", error);

    return loadPdfLogoDataUri();
  }
}

async function loadCertificateSignatureDataUri() {
  try {
    const signature = await readPublicAsset("signature-james-telford.png");

    return `data:image/png;base64,${signature.toString("base64")}`;
  } catch (error) {
    // The certificate still renders with a blank signature line.
    console.error("Unable to load the certificate signature:", error);

    return null;
  }
}

async function renderCertificateWithFont(
  source: GuaranteePdfSource,
  logoDataUri: string | null,
  signatureDataUri: string | null,
  fontFamily: string
) {
  const document = React.createElement(GuaranteePdfDocument, {
    logoDataUri,
    signatureDataUri,
    fontFamily,
    certificate: guaranteeCertificateFromSource(source),
  }) as unknown as React.ReactElement<DocumentProps>;

  return renderToBuffer(document);
}

/*
 * Renders the certificate. If anything optional fails (font, logo,
 * signature) or Carlito cannot render some text, the PDF is retried with
 * the built-in Helvetica and without images, so sending the guarantee is
 * not blocked by an asset problem.
 */
export async function renderGuaranteePdf(
  source: GuaranteePdfSource
): Promise<Buffer> {
  const [logoDataUri, fontFamily, signatureDataUri] = await Promise.all([
    loadCertificateLogoDataUri(),
    loadCertificateFont(),
    loadCertificateSignatureDataUri(),
  ]);

  try {
    return await renderCertificateWithFont(
      source,
      logoDataUri,
      signatureDataUri,
      fontFamily
    );
  } catch (error) {
    console.error(
      "Guarantee PDF render failed, retrying with Helvetica:",
      error
    );

    return renderCertificateWithFont(source, null, null, "Helvetica");
  }
}

export function guaranteePdfFilename(
  guaranteeNumber: string,
  title: string | null | undefined
) {
  return `${guaranteeNumber}-${title || "Guarantee"}`
    .replace(/[^a-zA-Z0-9-_ ]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function guaranteeClientName(
  client:
    | {
        display_name?: string | null;
        first_name?: string | null;
        last_name?: string | null;
      }
    | null
    | undefined
) {
  return (
    client?.display_name ||
    [client?.first_name, client?.last_name].filter(Boolean).join(" ") ||
    "Customer"
  );
}
