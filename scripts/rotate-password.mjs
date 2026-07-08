import { readFile, writeFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

const { subtle } = webcrypto;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const args = parseArgs(process.argv.slice(2));

if (!args.in || !args.out || !args.old || !args.new) {
  console.error("Usage: node scripts/rotate-password.mjs --in encrypted-trip.js --out encrypted-trip.js --old 'current-password' --new 'new-password'");
  process.exit(1);
}

const source = await readFile(args.in, "utf8");
const payload = parsePayload(source);
const plaintext = await decrypt(payload, args.old);
const encrypted = await encrypt(plaintext, args.new, Number(args.iterations || payload.iterations || 250000));

await writeFile(args.out, encrypted, "utf8");
console.log(`Rotated password for ${args.out}`);

function parsePayload(source) {
  const match = source.match(/window\.TRIP_PAYLOAD\s*=\s*(\{[\s\S]*\});?\s*$/);
  if (!match) {
    throw new Error("Could not find window.TRIP_PAYLOAD assignment.");
  }
  return JSON.parse(match[1]);
}

async function decrypt(payload, password) {
  const salt = fromBase64(payload.salt);
  const iv = fromBase64(payload.iv);
  const ciphertext = fromBase64(payload.ciphertext);
  const key = await deriveKey(password, salt, payload.iterations, ["decrypt"]);
  const plaintext = await subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return decoder.decode(plaintext);
}

async function encrypt(plaintext, password, iterations) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(password, salt, iterations, ["encrypt"]);
  const ciphertext = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plaintext)));
  return `window.TRIP_PAYLOAD = ${JSON.stringify(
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
}

async function deriveKey(password, salt, iterations, usages) {
  const baseKey = await subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
}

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

function fromBase64(value) {
  return Uint8Array.from(Buffer.from(value, "base64"));
}

function toBase64(bytes) {
  return Buffer.from(bytes).toString("base64");
}
