import { z } from 'zod';
import { MAX_BACKUP_FILE_BYTES, MAX_BACKUP_BYTES, validateBackup, type PayrollBackup, utf8Bytes } from './backup-format';

const ITERATIONS = 310_000;
const context = new TextEncoder().encode('pars-payroll-encrypted-backup:v1');
const base64 = (bytes: Uint8Array) => {
  let value = '';
  for (let i = 0; i < bytes.length; i += 16_384) value += String.fromCharCode(...bytes.subarray(i, i + 16_384));
  return btoa(value);
};
function unbase64(value: string) { return Uint8Array.from(atob(value), char => char.charCodeAt(0)); }
function requireCrypto() {
  if (!globalThis.crypto?.subtle) throw new Error('Yedekleme için sunucu bilgisayarda http://localhost:3000 adresini açın veya HTTPS kullanın.');
}
async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const b64 = z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/);
const envelopeSchema = z.object({ format: z.literal('pars-encrypted-backup'), version: z.literal(1), algorithm: z.literal('AES-256-GCM'), kdf: z.literal('PBKDF2-SHA256'), iterations: z.literal(ITERATIONS), salt: b64.length(24), iv: b64.length(16), ciphertext: b64.min(24).max(Math.ceil((MAX_BACKUP_BYTES + 16) / 3) * 4) }).strict();
export async function encryptBackup(data: PayrollBackup, password: string): Promise<string> {
  requireCrypto();
  if (password.length < 10 || password.length > 256) throw new Error('Yedek şifresi 10–256 karakter olmalı.');
  const checked = validateBackup(data), salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: context }, key, new TextEncoder().encode(JSON.stringify(checked)));
  return JSON.stringify({ format: 'pars-encrypted-backup', version: 1, algorithm: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: base64(salt), iv: base64(iv), ciphertext: base64(new Uint8Array(encrypted)) });
}
export async function decryptBackup(text: string, password: string): Promise<PayrollBackup> {
  requireCrypto();
  if (utf8Bytes(text) > MAX_BACKUP_FILE_BYTES) throw new Error('Yedek dosyası 6 MB sınırını aşıyor.');
  if (password.length < 10 || password.length > 256) throw new Error('Yedek şifresi 10–256 karakter olmalı.');
  let decrypted: ArrayBuffer;
  try {
    const envelope = envelopeSchema.parse(JSON.parse(text));
    const salt = unbase64(envelope.salt), iv = unbase64(envelope.iv);
    if (salt.length !== 16 || iv.length !== 12) throw new Error('Invalid envelope');
    const key = await derive(password, salt);
    decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: context }, key, unbase64(envelope.ciphertext));
  } catch { throw new Error('Şifre yanlış veya yedek dosyası bozulmuş.'); }
  if (decrypted.byteLength > MAX_BACKUP_BYTES) throw new Error('Tam yedek boyutu 4 MB sınırını aşıyor.');
  try { return validateBackup(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decrypted))); }
  catch (error) { throw new Error(error instanceof Error ? error.message : 'Yedek içeriği okunamadı.'); }
}
