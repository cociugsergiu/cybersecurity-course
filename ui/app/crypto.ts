// Password protection for backups, done entirely in this browser with the Web Crypto API: the password and the plain
// backup never leave the page. AES-GCM with a key from PBKDF2 (SHA-256). A forgotten password cannot be recovered.
export const ENCRYPTED = "course-studio-encrypted";
const ITERATIONS = 600_000;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function toB64(bytes: Uint8Array): string { // in chunks: spreading a large array into one call overflows the stack
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptJson(value: unknown, password: string): Promise<object> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFor(password, salt, ITERATIONS), new TextEncoder().encode(JSON.stringify(value))));
  return { format: ENCRYPTED, version: 1, cipher: "AES-GCM", kdf: "PBKDF2-SHA256", iterations: ITERATIONS, salt: b64(salt), iv: b64(iv), data: toB64(data) };
}

/** The backup inside, or null when the password is wrong or the file was changed. */
export async function decryptJson(file: any, password: string): Promise<unknown | null> {
  if (file?.format !== ENCRYPTED || file.version !== 1) return null;
  const iterations = Number(file.iterations);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 10_000_000) return null;
  try {
    const key = await keyFor(password, unb64(file.salt), iterations);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(file.iv) }, key, unb64(file.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch { return null; }
}
