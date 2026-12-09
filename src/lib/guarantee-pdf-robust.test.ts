/* Guarantee certificate text normalisation. Run: npx tsx src/lib/guarantee-pdf-robust.test.ts */
import assert from "node:assert/strict";
import { normalizePdfText } from "./guarantee-certificate";

assert.equal(normalizePdfText("Patricia\u00a0Newton"), "Patricia Newton");
assert.equal(normalizePdfText("a\u200bb\ufeffc"), "abc");
assert.equal(normalizePdfText("a\r\nb\rc"), "a\nb\nc");

console.log("guarantee text normalisation tests passed");
