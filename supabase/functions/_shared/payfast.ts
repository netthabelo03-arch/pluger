// PayFast: building the payment form, and checking its notifications (ITN).
// Docs: https://developers.payfast.co.za/docs#step_2_signature
import { crypto as stdCrypto } from 'https://deno.land/std@0.224.0/crypto/mod.ts';

export const sandbox = () => (Deno.env.get('PAYFAST_SANDBOX') ?? 'true') === 'true';
export const processUrl = () => (sandbox() ? 'https://sandbox.payfast.co.za/eng/process' : 'https://www.payfast.co.za/eng/process');
export const validateUrl = () => (sandbox() ? 'https://sandbox.payfast.co.za/eng/query/validate' : 'https://www.payfast.co.za/eng/query/validate');

/** PayFast's URL encoding: like encodeURIComponent, spaces as "+", upper-case hex. */
export function pfEncode(value: string): string {
  return encodeURIComponent(value.trim()).replace(/%20/g, '+').replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

async function md5(text: string): Promise<string> {
  const digest = await stdCrypto.subtle.digest('MD5', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The signature over the fields, in the order given. The payment form skips
 * empty fields; an ITN is signed over every field it was sent with.
 */
export async function signature(fields: [string, string][], passphrase?: string, keepEmpty = false): Promise<string> {
  let text = fields.filter(([k, v]) => k !== 'signature' && (keepEmpty || v !== '')).map(([k, v]) => `${k}=${pfEncode(v)}`).join('&');
  if (passphrase) text += `&passphrase=${pfEncode(passphrase)}`;
  return md5(text);
}
