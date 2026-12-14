import assert from 'node:assert/strict';
import test from 'node:test';
import { isSessionAuthError, parseValidNumber } from '../src/utils/errorHelpers.ts';

test('isSessionAuthError detects genuine auth/JWT failures without flagging generic input errors', () => {
  assert.equal(isSessionAuthError({ code: 'PGRST301', message: 'JWT expired' }), true);
  assert.equal(isSessionAuthError({ code: '42501', message: 'permission denied' }), true);
  assert.equal(isSessionAuthError({ message: 'Invalid Refresh Token: Refresh Token Not Found' }), true);
  assert.equal(isSessionAuthError({ message: 'User is banned' }), true);

  // Generic DB/validation errors containing "invalid" must NOT log user out / say "akun expired"
  assert.equal(isSessionAuthError({ code: '22P02', message: 'invalid input syntax for type numeric: "NaN"' }), false);
  assert.equal(isSessionAuthError({ message: 'invalid input value for enum' }), false);
  assert.equal(isSessionAuthError(null), false);
});

test('parseValidNumber safely parses integer/decimal strings and rejects NaN or negative values', () => {
  assert.equal(parseValidNumber('10'), 10);
  assert.equal(parseValidNumber('1,5', 0), 1.5);
  assert.equal(parseValidNumber('0', 0), 0);
  assert.equal(parseValidNumber('0', 0.01), null);
  assert.equal(parseValidNumber('-5', 0), null);
  assert.equal(parseValidNumber('', 0), null);
  assert.equal(parseValidNumber('abc', 0), null);
});
