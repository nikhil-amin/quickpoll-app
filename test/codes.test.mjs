import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeFromInput, normalizeCode } from '../src/lib/api.js';

test('poll codes are read in any case, with spaces or dashes', () => {
  assert.equal(normalizeCode('abcd2345'), 'ABCD2345');
  assert.equal(normalizeCode(' ABCD-2345 '), 'ABCD2345');
  assert.equal(normalizeCode('abcd 2345'), 'ABCD2345');
});

test('look-alike characters and wrong lengths are not codes', () => {
  assert.equal(normalizeCode('ABCD234'), null);
  assert.equal(normalizeCode('ABCD23450'), null);
  assert.equal(normalizeCode('ABCD2O45'), null); // letter O
  assert.equal(normalizeCode('ABCD2I45'), null); // letter I
  assert.equal(normalizeCode(''), null);
  assert.equal(normalizeCode(undefined), null);
});

test('a pasted poll link gives its code', () => {
  assert.equal(codeFromInput('https://quickpoll.example.com/poll/abcd2345'), 'ABCD2345');
  assert.equal(codeFromInput('https://quickpoll.example.com/poll/ABCD2345/?ref=x'), 'ABCD2345');
  assert.equal(codeFromInput('abcd2345'), 'ABCD2345');
  assert.equal(codeFromInput('https://quickpoll.example.com/'), null);
});
