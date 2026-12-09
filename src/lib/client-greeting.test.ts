/* Greeting name for client emails. Run: npx tsx src/lib/client-greeting.test.ts */
import assert from "node:assert/strict";
import { clientFullName, clientGreetingName, applyGreetingNameToFirstLine } from "./client-greeting";

assert.equal(
  clientGreetingName({ friendly_name: "Pat", display_name: "Patricia Newton", first_name: "Patricia", last_name: "Newton" }),
  "Pat"
);
assert.equal(clientGreetingName({ friendly_name: "  Pat  ", display_name: "Patricia Newton" }), "Pat");
assert.equal(clientGreetingName({ friendly_name: "", display_name: "Patricia Newton" }), "Patricia Newton");
assert.equal(clientGreetingName({ friendly_name: "   ", display_name: "Patricia Newton" }), "Patricia Newton");
assert.equal(clientGreetingName({ friendly_name: null, display_name: null, first_name: "Patricia", last_name: "Newton" }), "Patricia Newton");
assert.equal(clientGreetingName({ first_name: "Patricia" }), "Patricia");
assert.equal(clientGreetingName(null), "Customer");
assert.equal(clientGreetingName({}, "Unnamed client"), "Unnamed client");
assert.equal(clientFullName({ friendly_name: "Pat", display_name: "Patricia Newton" }), "Patricia Newton");


assert.equal(applyGreetingNameToFirstLine("Hi {{client_name}},\n\nThanks."), "Hi {{greeting_name}},\n\nThanks.");
assert.equal(applyGreetingNameToFirstLine("Dear {{client_name}}\nBody"), "Dear {{greeting_name}}\nBody");
assert.equal(applyGreetingNameToFirstLine("DEAR {{ client_name }},\nBody"), "DEAR {{greeting_name}},\nBody");
assert.equal(applyGreetingNameToFirstLine("Hello {{client_name}} and {{client_name}}\nx"), "Hello {{greeting_name}} and {{greeting_name}}\nx");
assert.equal(applyGreetingNameToFirstLine("Hi {{client_name}},"), "Hi {{greeting_name}},");
assert.equal(applyGreetingNameToFirstLine("Hi {{client_name}},\r\nNext"), "Hi {{greeting_name}},\r\nNext");
// Not a greeting: unchanged.
assert.equal(applyGreetingNameToFirstLine("Your invoice for {{client_name}}\nHi {{client_name}},"), "Your invoice for {{client_name}}\nHi {{client_name}},");
// Greeting on a later line only: unchanged.
assert.equal(applyGreetingNameToFirstLine("Thank you.\nHi {{client_name}},"), "Thank you.\nHi {{client_name}},");
// Hi-something words don't count as greetings.
assert.equal(applyGreetingNameToFirstLine("History for {{client_name}}"), "History for {{client_name}}");
assert.equal(applyGreetingNameToFirstLine("Hi {{greeting_name}},\n{{client_name}}"), "Hi {{greeting_name}},\n{{client_name}}");
assert.equal(applyGreetingNameToFirstLine(""), "");


// End-to-end style check: render like the send routes do.
function render(template: string, values: Record<string, string>) {
  let result = template;
  for (const [key, value] of Object.entries(values)) {
    result = result.replaceAll(`{{${key}}}`, value);
  }
  return result;
}
const pat = { friendly_name: "Pat", display_name: "Patricia Newton Ltd" };
const values = { client_name: clientFullName(pat), greeting_name: clientGreetingName(pat) };
const savedBody = "Dear {{client_name}},\n\nPlease find the quote for {{client_name}}.\n";
assert.equal(
  render(applyGreetingNameToFirstLine(savedBody), values),
  "Dear Pat,\n\nPlease find the quote for Patricia Newton Ltd.\n"
);
assert.equal(render("Invoice for {{client_name}}", values), "Invoice for Patricia Newton Ltd");
const newDefault = "Hi {{greeting_name}},\n\nThanks.";
assert.equal(render(applyGreetingNameToFirstLine(newDefault), values), "Hi Pat,\n\nThanks.");
const noFriendly = { friendly_name: null, display_name: "Patricia Newton" };
const v2 = { client_name: clientFullName(noFriendly), greeting_name: clientGreetingName(noFriendly) };
assert.equal(render(applyGreetingNameToFirstLine("Hi {{client_name}},"), v2), "Hi Patricia Newton,");

console.log("client-greeting tests passed");
