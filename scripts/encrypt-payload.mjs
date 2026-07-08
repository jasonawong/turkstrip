import { readFile, writeFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

const { subtle } = webcrypto;
const encoder = new TextEncoder();

const args = parseArgs(process.argv.slice(2));

if (!args.in || !args.out || !args.password) {
  console.error("Usage: node scripts/encrypt-payload.mjs --in trip-data.private.json --out encrypted-trip.js --password 'strong-password'");
  process.exit(1);
}

const plaintext = await readFile(args.in, "utf8");
const salt = randomBytes(16);
const iv = randomBytes(12);
const iterations = Number(args.iterations || 250000);
const baseKey = await subtle.importKey("raw", encoder.encode(args.password), "PBKDF2", false, ["deriveKey"]);
const key = await subtle.deriveKey(
  { name: "PBKDF2", hash: "SHA-256", salt, iterations },
  baseKey,
  { name: "AES-GCM", length: 256 },
  false,
  ["encrypt"]
);
const ciphertext = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plaintext)));

const output = `window.TRIP_PAYLOAD = ${JSON.stringify(
  {
    version: 1,
    algorithm: "AES-GCM",
    kdf: "PBKDF2",
    hash: "SHA-256",
    iterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(ciphertext)
  },
  null,
  2
)};\n`;

await writeFile(args.out, output, "utf8");
console.log(`Encrypted ${args.in} -> ${args.out}`);

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    const token = values[index];
    if (token.startsWith("--")) {
      parsed[token.slice(2)] = values[index + 1];
      index += 1;
    }
  }
  return parsed;
}

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  webcrypto.getRandomValues(bytes);
  return bytes;
}

function toBase64(bytes) {
  return Buffer.from(bytes).toString("base64");
}
