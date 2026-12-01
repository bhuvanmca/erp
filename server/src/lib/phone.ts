import { z } from 'zod';

/**
 * Indian phone number in the stored form +91XXXXXXXXXX, or null if it is not one.
 * Accepts what people type or paste: "+91 94422 75499", "94422-75499", "094422 75499", "919442275499".
 */
export function normalizePhone(raw: unknown): string | null {
  if (raw == null) return null;
  let d = String(raw).replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 ? `+91${d}` : null;
}

/** Required phone field: any common spacing is accepted and stored normalized. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = normalizePhone(v);
    if (!p) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a 10-digit mobile number' });
      return z.NEVER;
    }
    return p;
  });

/**
 * Digits to search phone columns with, or undefined if the query is not phone-like.
 * "94422 75499" → "9442275499"; a leading 91/0 prefix is kept only if it is part of the typed digits.
 */
export function phoneSearchDigits(q: string): string | undefined {
  if (!/^[\d\s+()-]+$/.test(q)) return undefined;
  const d = q.replace(/\D/g, '');
  return d.length >= 3 ? d : undefined;
}
