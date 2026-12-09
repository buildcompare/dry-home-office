/*
 * Greeting name for client emails ("Hi …,").
 *
 * Uses the client's Friendly Name (clients.friendly_name, set on the client
 * form as "Friendly Name" / "Contact / Friendly Name") when it is filled in,
 * otherwise the name the email used before: display name, then first + last
 * name, then "Customer".
 */

export type ClientGreetingParts = {
  friendly_name?: string | null;
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
};

function clean(value: string | null | undefined) {
  return typeof value === "string" ? value.trim() : "";
}

/** The name the email greeting used before friendly names: display name, else first + last. */
export function clientFullName(
  client: ClientGreetingParts | null | undefined,
  fallback = "Customer"
) {
  return (
    clean(client?.display_name) ||
    [clean(client?.first_name), clean(client?.last_name)]
      .filter(Boolean)
      .join(" ") ||
    fallback
  );
}

/** Friendly name when set, otherwise the previous greeting name. */
export function clientGreetingName(
  client: ClientGreetingParts | null | undefined,
  fallback = "Customer"
) {
  return clean(client?.friendly_name) || clientFullName(client, fallback);
}

/*
 * Greeting handling for email templates.
 *
 * {{client_name}} stays the client's full/display name everywhere.
 * {{greeting_name}} is the friendly name (falling back to the full name).
 *
 * Saved templates in the database usually start with "Hi {{client_name}},"
 * or "Dear {{client_name}},". When the first line of a template body is such
 * a greeting and uses {{client_name}}, that line only is switched to
 * {{greeting_name}}, so the greeting uses the friendly name while subjects
 * and later lines keep the full name.
 */

const GREETING_START =
  /^\s*(?:hi|hiya|hello|dear|good\s+(?:morning|afternoon|evening))\b/i;

const CLIENT_NAME_PLACEHOLDER =
  /\{\{\s*client_name\s*\}\}/gi;

/** Switch {{client_name}} to {{greeting_name}} on a greeting first line. */
export function applyGreetingNameToFirstLine(body: string) {
  if (typeof body !== "string" || !body) {
    return body;
  }

  const newline = body.search(/\r?\n/);
  const firstLine = newline === -1 ? body : body.slice(0, newline);
  const rest = newline === -1 ? "" : body.slice(newline);

  if (!GREETING_START.test(firstLine)) {
    return body;
  }

  return firstLine.replace(CLIENT_NAME_PLACEHOLDER, "{{greeting_name}}") + rest;
}
