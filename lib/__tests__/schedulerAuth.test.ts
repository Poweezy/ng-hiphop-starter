import { describe, expect, it } from 'vitest';
import { extractBearerToken, isBearerSecretValid } from '../schedulerAuth';

describe('extractBearerToken', () => {
  it('returns null for a missing header', () => {
    expect(extractBearerToken(null)).toBeNull();
  });

  it('extracts the token from a Bearer header', () => {
    expect(extractBearerToken('Bearer abc123')).toBe('abc123');
  });

  it('is case-insensitive on the scheme', () => {
    expect(extractBearerToken('bearer abc123')).toBe('abc123');
  });

  it('returns null for a non-Bearer scheme', () => {
    expect(extractBearerToken('Basic abc123')).toBeNull();
  });

  it('returns null when the token is missing', () => {
    expect(extractBearerToken('Bearer ')).toBeNull();
  });
});

describe('isBearerSecretValid', () => {
  const SECRET = 'cron-secret-value';

  it('accepts an exact match', () => {
    expect(isBearerSecretValid(SECRET, SECRET)).toBe(true);
  });

  it('rejects a wrong value', () => {
    expect(isBearerSecretValid('not-the-secret', SECRET)).toBe(false);
  });

  it('fails closed when no secret is configured', () => {
    expect(isBearerSecretValid(SECRET, undefined)).toBe(false);
    expect(isBearerSecretValid(SECRET, '')).toBe(false);
  });

  it('fails closed when the request carries no token', () => {
    expect(isBearerSecretValid(null, SECRET)).toBe(false);
  });

  it('rejects values of a different length', () => {
    expect(isBearerSecretValid('short', SECRET)).toBe(false);
  });
});
