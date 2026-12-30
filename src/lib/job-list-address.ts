type JobListAddress = {
  address_line_1?: string | null;
  address_line_2?: string | null;
  town?: string | null;
  county?: string | null;
  postcode?: string | null;
};

const MAX_LENGTH = 48;

function clean(value: string | null | undefined) {
  return (value ?? "").trim();
}

function parts(value: string | null | undefined) {
  return clean(value)
    .split(/[\r\n,]+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function hasAddress(address: JobListAddress | null | undefined): address is JobListAddress {
  return Boolean(
    address &&
      [address.address_line_1, address.address_line_2, address.town, address.county, address.postcode]
        .some((value) => clean(value))
  );
}

/*
 * Short site address for the Jobs list. Like the invoice and contract PDFs,
 * use the client's address only when the job has no address at all.
 */
export function getJobListAddress(
  job: JobListAddress,
  client?: JobListAddress | null
): { full: string; short: string } | null {
  const address = hasAddress(job) ? job : hasAddress(client) ? client : null;
  if (!address) return null;

  const first = parts(address.address_line_1);
  const second = parts(address.address_line_2);
  let full = first[0] ?? second[0] ?? "";
  if (!full) return null;

  if (/^\d+[a-z]?(?:\s*[-–/]\s*\d+[a-z]?)?$/i.test(full)) {
    const next =
      first.length > 0
        ? first[1] ?? second[0] ?? parts(address.town)[0]
        : second[1] ?? parts(address.town)[0];
    if (next) full = `${full} ${next}`;
  }

  const chars = Array.from(full);
  let short = full;
  if (chars.length > MAX_LENGTH) {
    const cut = chars.slice(0, MAX_LENGTH - 1).join("");
    const lastSpace = cut.lastIndexOf(" ");
    short = (lastSpace >= MAX_LENGTH / 2 ? cut.slice(0, lastSpace) : cut).trimEnd() + "…";
  }

  return { full, short };
}
