function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function hashPhoneE164(e164Phone: string): Promise<string> {
  const normalized = e164Phone.trim();
  const data = new TextEncoder().encode(`dti-music-phone-v1:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesKey(e164Phone: string, password: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(`dti-music-salt-v1:${e164Phone.trim()}`),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptEmailForPhone(
  e164Phone: string,
  password: string,
  email: string
): Promise<{ cipherEmail: string; iv: string }> {
  const key = await deriveAesKey(e164Phone, password);
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    new TextEncoder().encode(email.trim().toLowerCase())
  );
  return {
    cipherEmail: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(ivBytes),
  };
}

export async function decryptEmailForPhone(
  e164Phone: string,
  password: string,
  cipherEmail: string,
  iv: string
): Promise<string> {
  const key = await deriveAesKey(e164Phone, password);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv) as BufferSource },
    key,
    fromBase64(cipherEmail) as BufferSource
  );
  return new TextDecoder().decode(decrypted);
}
