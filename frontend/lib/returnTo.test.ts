import { describe, expect, it } from 'vitest';
import { isGateExemptPath, safeReturnTo } from './returnTo';

describe('safeReturnTo', () => {
  it.each([
    '/', '/pools', '/pools/42', '/pools?sort=newest', '/pools#applications',
    '/pools/42?tab=votes#results', '/login-help', '/Login',
    '/pools?returnTo=https://example.com',
  ])('preserves internal destination %j', (value) => {
    expect(safeReturnTo(value)).toBe(value);
  });

  it.each([
    null, undefined, '', 'pools', '?tab=votes', '#results',
    'https://evil.example/path', 'http://evil.example',
    'https://fundflow.invalid/pools', 'javascript:alert(1)',
    '//evil.example', '///evil.example/path',
    '\\evil.example', '/\\evil.example', '/pools\\42',
    '/login', '/login/', '/login/nested', '/login?returnTo=/pools',
    '/login#connect', '/pools/../login', '/%2e/login',
  ])('falls back to root for %j', (value) => {
    expect(safeReturnTo(value)).toBe('/');
  });

  it.each(Array.from({ length: 33 }, (_, index) => index === 32 ? 127 : index))(
    'rejects control character with code %i', (code) => {
      expect(safeReturnTo(`/pools${String.fromCharCode(code)}42`)).toBe('/');
    },
  );

  it('normalizes internal dot segments while preserving query and fragment', () => {
    expect(safeReturnTo('/pools/../dashboard?tab=grants#latest'))
      .toBe('/dashboard?tab=grants#latest');
  });
});

describe('isGateExemptPath', () => {
  it.each(['/login', '/login/', '/login/connect', '/embed', '/embed/', '/embed/pools/42'])(
    'exempts %j', (pathname) => {
      expect(isGateExemptPath(pathname)).toBe(true);
    },
  );

  it.each([null, '', '/', '/pools', '/dashboard', '/logins', '/login-help',
    '/embedded', '/embed-help', '/Login', '/Embed', '//login', '/pools/login'])(
    'keeps %j behind the gate', (pathname) => {
      expect(isGateExemptPath(pathname)).toBe(false);
    },
  );
});
