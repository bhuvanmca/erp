import { describe, expect, it } from 'vitest';
import { shareToken, verifyShareToken, whatsappNumber } from '../src/lib/share';

describe('whatsappNumber', () => {
  it('adds the India country code to 10-digit mobiles', () => {
    expect(whatsappNumber('98765 43210')).toBe('919876543210');
    expect(whatsappNumber('09876543210')).toBe('919876543210');
  });

  it('keeps numbers that already have a country code', () => {
    expect(whatsappNumber('+91-98765-43210')).toBe('919876543210');
    expect(whatsappNumber('+44 7700 900123')).toBe('447700900123');
  });

  it('rejects things that are not phone numbers', () => {
    expect(whatsappNumber('')).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
    expect(whatsappNumber('12345')).toBeNull();
  });
});

describe('share tokens', () => {
  it('accepts the token for the same document only', () => {
    const t = shareToken('quotation', 7);
    expect(t).toHaveLength(32);
    expect(verifyShareToken('quotation', 7, t)).toBe(true);
    expect(verifyShareToken('quotation', 8, t)).toBe(false);
    expect(verifyShareToken('order', 7, t)).toBe(false);
    expect(verifyShareToken('quotation', 7, 'x')).toBe(false);
  });
});
