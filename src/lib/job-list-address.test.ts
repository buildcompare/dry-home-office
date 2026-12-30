/* Short addresses on the Jobs list. Run: npx tsx src/lib/job-list-address.test.ts */
import assert from "node:assert/strict";
import { getJobListAddress } from "./job-list-address";

const full = (...args: Parameters<typeof getJobListAddress>) => getJobListAddress(...args)?.full ?? null;

assert.equal(full({ address_line_1: "12 Oak Lane", address_line_2: "Caxton", town: "Reading" }), "12 Oak Lane");
assert.equal(full({ address_line_1: "  8 Mill Road, Reading, RG1 1AA " }), "8 Mill Road");
assert.equal(full({ address_line_1: "\r\n4 Church Street\nReading" }), "4 Church Street");
assert.equal(full({ address_line_1: "Rose Cottage" }), "Rose Cottage");
assert.equal(full({ address_line_1: "12, Oak Lane, Reading" }), "12 Oak Lane");
assert.equal(full({ address_line_1: "12\nOak Lane" }), "12 Oak Lane");
assert.equal(full({ address_line_1: "12", address_line_2: "Oak Lane", town: "Reading" }), "12 Oak Lane");
assert.equal(full({ address_line_1: "12A", address_line_2: "Oak Lane" }), "12A Oak Lane");
assert.equal(full({ address_line_1: "12-14", address_line_2: "Oak Lane" }), "12-14 Oak Lane");
assert.equal(full({ address_line_1: "12" }), "12");

const client = { address_line_1: "3 Client Road", town: "Wokingham" };
assert.equal(full({ address_line_1: "12 Oak Lane" }, client), "12 Oak Lane");
assert.equal(full({ address_line_1: null }, client), "3 Client Road");
assert.equal(full({ address_line_1: "  " }, client), "3 Client Road");
// Don't attach the client's street to a different site that only has a town.
assert.equal(full({ town: "Reading" }, client), null);
assert.equal(full({ address_line_2: "Rear workshop" }, client), "Rear workshop");
assert.equal(getJobListAddress({}), null);
assert.equal(getJobListAddress({ address_line_1: " , \n" }, null), null);

const long = getJobListAddress({ address_line_1: "The Old Coach House at the rear of Saint Michael's Church" });
assert.ok(long);
assert.ok(long.short.length <= 48);
assert.ok(long.short.endsWith("…"));
assert.equal(long.full, "The Old Coach House at the rear of Saint Michael's Church");
assert.equal(getJobListAddress({ address_line_1: "12 Oak Lane" })?.short, "12 Oak Lane");

console.log("job-list-address tests passed");
