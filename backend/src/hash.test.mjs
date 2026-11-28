import assert from "node:assert";
import { commentHash, normalizeComment } from "./hash.mjs";

const PDA = "2FYz3wBQRCKJ6bwLCi6eCiVvbgbsGWLzMYBRUsCgwEQe";
const SALT = Buffer.from("0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20", "hex");

const vectors = [
  ["Ürün çok kaliteli, kargo hızlıydı.", "d06e92aa0e24a6e9f90403a918bfaa18d2aef8edb8f75dc6b5041587cd4f4b41"],
  [normalizeComment(" Cafe\u0301 harika \n"), "8f52bb803733137e99a8f59f72f45a05762e5e21a2ba15d5e6583ac92a670a06"],
  ["Harika", "a459154167bedac3f0ab6bfad8157b65c12a5b3d10adc06ac35133658d2780f6"],
];
vectors.forEach(([text, expected], i) => {
  assert.strictEqual(commentHash(text, PDA, SALT).toString("hex"), expected);
  console.log(`V${i + 1} OK`);
});
