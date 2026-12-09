/*
 * Customer guarantee certificate: the one place that turns a guarantee
 * record into the figures and wording printed on the certificate. Used
 * by the PDF (GuaranteePdfDocument), the on-screen certificate
 * (GuaranteeCertificate) and the email attachment, so they never drift.
 *
 * Standard sections use James's approved wording. Record-driven fields
 * (customer, address, dates, works covered, period, work type) are
 * dynamic. Customer guarantees must not show the company's street
 * address, registered office or incorporation date.
 */

export const GUARANTEE_COMPANY = {
  name: "Dry Home Damp Proofing Solutions Ltd",
  phone: "0118 9740 020",
  email: "Contact@dryhomedampproofing.co.uk",
  website: "www.dryhomedampproofing.co.uk",
  companyNumber: "16804053",
  signatoryName: "James Telford",
  signatoryPosition: "Director",
  /* The schema has no insurer column, so the standard insurer is used. */
  insurer: "Zurich",
} as const;

/* Old default text pre-filled on the New Guarantee form. Kept so records
 * still holding the unedited default do not add extra bullets. */
const LEGACY_DEFAULT_TERMS =
  "This guarantee applies to the works described above and is subject to the property being adequately maintained. Any defects or concerns should be reported to Dry Home Damp Proofing Solutions LTD as soon as reasonably possible.";

const LEGACY_DEFAULT_EXCLUSIONS =
  "This guarantee does not cover damage caused by building movement, structural defects, flooding, plumbing leaks, defective external maintenance, alterations by third parties, or circumstances outside the scope of the original works.";

export type CertificateWorkItem = {
  lead: string | null;
  text: string;
};

export type GuaranteeCertificateInput = {
  guaranteeNumber: string;
  guaranteeType?: string | null;
  title?: string | null;
  issueDate?: string | null;
  expiryDate?: string | null;
  durationYears?: number | null;
  coveredWorks?: string | null;
  terms?: string | null;
  exclusions?: string | null;
  customerMessage?: string | null;
  clientName: string;
  clientCompanyName?: string | null;
  propertyAddress?: string | null;
  quoteNumber?: string | null;
  quoteDate?: string | null;
  jobNumber?: string | null;
  jobTitle?: string | null;
  completionDate?: string | null;
  /* true = invoice(s) paid in full, false = not, null = unknown */
  paidInFull?: boolean | null;
};

export type GuaranteeCertificate = {
  company: typeof GUARANTEE_COMPANY;
  guaranteeNumber: string;
  subtitle: string;
  intro: string;
  customerMessage: string | null;
  rows: { label: string; value: string; strong?: boolean }[][];
  works: CertificateWorkItem[];
  guarantees: string[];
  claim: { text: string; insurerLead: string; insurer: string };
  notCoveredIntro: string;
  notCovered: string[];
  aftercare: string[];
  legalRights: string;
  signedDate: string;
  customerName: string;
  footer: string;
};

/* ---------- small helpers ---------- */

/*
 * Non-breaking spaces (U+00A0) crash react-pdf's font engine (fontkit) when
 * the text is set in the bundled Carlito font ("Offset is outside the bounds
 * of the DataView"). Text pasted from Word or a web page often contains
 * them, so they are turned into ordinary spaces here. The on-screen
 * certificate uses the same text, so both stay identical.
 */
export function normalizePdfText(value: string) {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b\u2060\ufeff]/g, "")
    .replace(/\r\n?/g, "\n");
}

function clean(value: string | null | undefined) {
  return normalizePdfText(String(value ?? "")).trim();
}

function parseDate(value: string | null | undefined) {
  const text = clean(value).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);

  if (!match) {
    return null;
  }

  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function formatCertificateDate(value: string | null | undefined) {
  const date = parseDate(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function addYears(value: string | null | undefined, years: number) {
  const date = parseDate(value);

  if (!date || !Number.isFinite(years) || years <= 0) {
    return null;
  }

  date.setUTCFullYear(date.getUTCFullYear() + years);

  return date.toISOString().slice(0, 10);
}

/** "Damp Proofing" -> "damp remedial works" etc., from the guarantee type. */
export function guaranteeWorkType(guaranteeType: string | null | undefined) {
  const type = clean(guaranteeType).toLowerCase();

  if (!type || /damp/.test(type)) return "damp remedial works";
  if (/woodworm/.test(type)) return "woodworm treatment works";
  if (/dry rot|wet rot|timber/.test(type)) return "timber treatment works";
  if (/mould/.test(type)) return "mould treatment works";
  if (/insulation/.test(type)) return "wall insulation works";

  return "remedial works";
}

function titleCase(text: string) {
  return text.replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
}

export function guaranteePeriodText(years: number | null | undefined) {
  if (!years || !Number.isFinite(years) || years <= 0) {
    return "";
  }

  return `${years} ${years === 1 ? "year" : "years"}`;
}

/** Street, town, county then postcode on one line (customer's property). */
export function formatPropertyAddress(
  record:
    | {
        address_line_1?: string | null;
        address_line_2?: string | null;
        town?: string | null;
        county?: string | null;
        postcode?: string | null;
      }
    | null
    | undefined
) {
  const parts = [
    record?.address_line_1,
    record?.address_line_2,
    record?.town,
    record?.county,
  ]
    .map(clean)
    .filter(Boolean);

  const postcode = clean(record?.postcode);
  const joined = parts.join(", ");

  return [joined, postcode].filter(Boolean).join(joined && postcode ? " " : "");
}

/**
 * Split the free-text "covered works" into numbered items. Existing
 * numbering/bullets are stripped, and a short "Heading: detail" prefix
 * becomes the bold lead-in.
 */
export function parseCoveredWorks(text: string | null | undefined): CertificateWorkItem[] {
  return clean(text)
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*•–])\s+/, "").trim())
    .filter(Boolean)
    .map((line) => {
      const colon = line.indexOf(":");

      if (colon > 2 && colon <= 70 && colon < line.length - 1) {
        return {
          lead: `${line.slice(0, colon).trim()}: `,
          text: line.slice(colon + 1).trim(),
        };
      }

      return { lead: null, text: line };
    });
}

function extraBullets(text: string | null | undefined, legacyDefault: string) {
  const value = clean(text);

  if (!value || value.replace(/\s+/g, " ") === legacyDefault) {
    return [];
  }

  return value
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*•–])\s+/, "").trim())
    .filter(Boolean);
}

function upperFirst(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ---------- builder ---------- */

export function buildGuaranteeCertificate(input: GuaranteeCertificateInput): GuaranteeCertificate {
  const company = GUARANTEE_COMPANY;
  const number = clean(input.guaranteeNumber);
  const workType = guaranteeWorkType(input.guaranteeType);
  const years =
    input.durationYears && Number.isFinite(input.durationYears) && input.durationYears > 0
      ? Number(input.durationYears)
      : null;

  const subtitle = `${years ? `${years}-Year ` : ""}Insurance-Backed Guarantee for ${titleCase(workType)}`;

  const issue = clean(input.issueDate) || null;
  const expiry = clean(input.expiryDate) || (years ? addYears(issue, years) : null);
  const completion = clean(input.completionDate) || issue;

  const customer = clean(input.clientCompanyName)
    ? `${clean(input.clientName)} (${clean(input.clientCompanyName)})`
    : clean(input.clientName);

  const quote = clean(input.quoteNumber)
    ? `${clean(input.quoteNumber)}${
        formatCertificateDate(input.quoteDate)
          ? ` (dated ${formatCertificateDate(input.quoteDate)})`
          : ""
      }`
    : "Not applicable";

  const jobNumber = clean(input.jobNumber);
  const jobTitle = clean(input.jobTitle);
  const jobLabel = /^#?\d+$/.test(jobNumber) ? `Job #${jobNumber.replace("#", "")}` : jobNumber;
  const job = [jobLabel, jobTitle].filter(Boolean).join(" – ") || "Not recorded";

  const payment =
    input.paidInFull === false ? "Balance outstanding" : "Paid in full";

  const works = parseCoveredWorks(input.coveredWorks);

  const gravelTrap = /gravel trap/i.test(clean(input.coveredWorks));

  const customerName = clean(input.clientName) || "Customer";

  return {
    company,
    guaranteeNumber: number,
    subtitle,
    intro: `This certificate confirms that ${company.name} has completed the ${workType} described below at the property named above, and guarantees those works on the terms set out in this certificate.`,
    customerMessage: clean(input.customerMessage) || null,
    rows: [
      [
        { label: "Certificate number", value: number, strong: true },
        { label: "Guarantee period", value: guaranteePeriodText(years) || "Not specified" },
      ],
      [
        { label: "Customer", value: customer || "Customer" },
        { label: "Start date", value: formatCertificateDate(issue) || "Not set" },
      ],
      [
        { label: "Property address", value: clean(input.propertyAddress) || "Not recorded" },
        { label: "End date", value: formatCertificateDate(expiry) || "Not set" },
      ],
      [
        { label: "Quotation", value: quote },
        { label: "Work completed", value: formatCertificateDate(completion) || "Not set" },
      ],
      [
        { label: "Job reference", value: job },
        { label: "Payment", value: payment },
      ],
    ],
    works,
    guarantees: [
      "If the treated problem returns in the treated area within the guarantee period because our treatment or workmanship has failed, we will inspect and, where our work is at fault, put it right free of charge.",
      "This guarantee is valid because the work has been paid for in full.",
      `This guarantee is insurance-backed, so it can still be claimed if ${company.name} stops trading.`,
      "This guarantee stays with the customer named on this certificate. It does not pass to a new owner if the property is sold.",
      ...extraBullets(input.terms, LEGACY_DEFAULT_TERMS),
    ],
    claim: {
      text: `Quoting certificate number ${number}, contact us by phone on ${company.phone} or by email at ${company.email}. We will arrange an inspection within 10 working days.`,
      insurerLead: "If we have stopped trading, claim through our insurer: ",
      insurer: company.insurer,
    },
    notCoveredIntro: "This guarantee does not cover:",
    notCovered: [
      `new sources of moisture arising after our work, such as plumbing leaks, roof or gutter failure, flooding, or raised ground or soil levels against the wall${
        gravelTrap ? " (including the gravel trap being filled in or bridged again)" : ""
      };`,
      "condensation caused by heating and ventilation conditions;",
      "damage to, or later alterations of, the treated area by others;",
      "any areas we did not treat;",
      "decoration and redecoration;",
      "problems caused by failure to follow our aftercare advice;",
      "garden and vegetation clearance.",
    ]
      .map(upperFirst)
      .concat(extraBullets(input.exclusions, LEGACY_DEFAULT_EXCLUSIONS).map(upperFirst)),
    aftercare: [
      gravelTrap
        ? "Keep the gravel trap clear and below the level of the DPC."
        : "Keep external ground levels below the level of the DPC.",
      "Do not let soil, planting or paving build up against the wall.",
      "New plaster needs time to dry out before full decoration. Some salt staining can appear as walls dry out; this is normal.",
      "Keep the room heated and ventilated.",
    ],
    legalRights:
      "This guarantee is in addition to your legal rights as a consumer and does not affect them.",
    signedDate: formatCertificateDate(issue) || "",
    customerName,
    footer: `${company.name}   |   Company number ${company.companyNumber}   |   Certificate ${number}`,
  };
}

export const CERTIFICATE_SECTION_TITLES = {
  works: "Work covered by this guarantee",
  guarantee: "What we guarantee",
  claim: "How to make a claim",
  notCovered: "What is not covered",
  aftercare: "Aftercare advice",
  legal: "Your legal rights",
} as const;
