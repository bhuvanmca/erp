import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config';

/**
 * Unguessable token for a customer-facing link to one document, e.g. a quotation PDF sent on WhatsApp.
 * Signed with the server secret, so no database column is needed; it keeps working as long as
 * JWT_ACCESS_SECRET is unchanged.
 */
export function shareToken(kind: string, id: number): string {
  return createHmac('sha256', config.jwtAccessSecret).update(`share:${kind}:${id}`).digest('base64url').slice(0, 32);
}

export function verifyShareToken(kind: string, id: number, token: string): boolean {
  const expected = Buffer.from(shareToken(kind, id));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Mobile number in the international digits-only form wa.me expects.
 * 10-digit Indian numbers get the 91 country code; returns null if it does not look like a phone number.
 */
export function whatsappNumber(raw: string | null | undefined): string | null {
  let d = (raw ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}
