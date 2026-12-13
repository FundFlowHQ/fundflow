import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('serializes multiple rows and columns with CRLF separators and no trailing newline', () => {
    expect(toCsv(['Name', 'Amount'], [['Alice', 10], ['Bob', 0]]))
      .toBe('Name,Amount\r\nAlice,10\r\nBob,0');
  });

  it.each([
    ['plain text', 'plain text'],
    ['a,b', '"a,b"'],
    ['say "hello"', '"say ""hello"""'],
    ['""', '""""""'],
    ['line 1\nline 2', '"line 1\nline 2"'],
    ['line 1\rline 2', '"line 1\rline 2"'],
    ['line 1\r\nline 2', '"line 1\r\nline 2"'],
    ['a,"b"\nc', '"a,""b""\nc"'],
    ['', ''],
    [null, ''],
    [undefined, ''],
    [0, '0'],
    [false, 'false'],
    [true, 'true'],
    [' café ', ' café '],
  ])('escapes cell %j as %j', (value, expected) => {
    expect(toCsv(['Value'], [[value]])).toBe(`Value\r\n${expected}`);
  });

  it('escapes headers using the same CSV rules as data cells', () => {
    expect(toCsv(['Full,name', 'Say "hello"', 'Line\nbreak'], []))
      .toBe('"Full,name","Say ""hello""","Line\nbreak"');
  });

  it('preserves empty cells across a row', () => {
    expect(toCsv(['a', 'b', 'c'], [[null, undefined, '']]))
      .toBe('a,b,c\r\n,,');
  });

  it('returns only headers when there are no data rows', () => {
    expect(toCsv(['Name', 'Amount'], [])).toBe('Name,Amount');
  });

  it('returns an empty string for empty headers and rows', () => {
    expect(toCsv([], [])).toBe('');
  });
});
