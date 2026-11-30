/**
 * TEST PLAN 5 - Unit test (logic + boundaries) of services/duration.js and
 * ui/format.js. These are "pure" functions: text in, text/number out, no
 * Google, YouTube or page needed, so no fakes are used at all.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDuration } from '../services/duration.js';
import { formatDuration, formatDate, formatCount } from '../ui/format.js';

// --- parseDuration: YouTube's "PT1H2M3S" text -> total seconds -------------

test('T5.1 seconds only: PT45S -> 45', () => {
  assert.equal(parseDuration('PT45S'), 45);
});

test('T5.2 minutes and seconds: PT3M20S -> 200', () => {
  assert.equal(parseDuration('PT3M20S'), 200);
});

test('T5.3 hours, minutes, seconds: PT1H2M3S -> 3723', () => {
  assert.equal(parseDuration('PT1H2M3S'), 3723);
});

test('T5.4 parts may be missing: PT1H -> 3600, PT2M -> 120, PT1H5S -> 3605', () => {
  assert.equal(parseDuration('PT1H'), 3600);
  assert.equal(parseDuration('PT2M'), 120);
  assert.equal(parseDuration('PT1H5S'), 3605);
});

test('T5.5 days (very long live streams): P1DT2H -> 93600', () => {
  assert.equal(parseDuration('P1DT2H'), 93600);
});

test('T5.6 boundary: zero-length values P0D and PT0S -> 0', () => {
  assert.equal(parseDuration('P0D'), 0);
  assert.equal(parseDuration('PT0S'), 0);
});

test('T5.7 boundary: "P", "PT" and a trailing "T" are not durations -> null', () => {
  assert.equal(parseDuration('P'), null);
  assert.equal(parseDuration('PT'), null);
  assert.equal(parseDuration('P1DT'), null);
});

test('T5.8 bad input -> null (missing, empty, wrong type, garbage)', () => {
  assert.equal(parseDuration(undefined), null);
  assert.equal(parseDuration(''), null);
  // A number on purpose: checks the function survives the wrong type.
  // The type note tells the editor this is intentional, so it won't warn.
  assert.equal(parseDuration(/** @type {any} */ (125)), null);
  assert.equal(parseDuration('3:20'), null);
  assert.equal(parseDuration('pt3m20s'), null);
});

// --- formatDuration: seconds -> "m:ss" or "h:mm:ss" ------------------------

test('T5.9 unknown length -> "—"', () => {
  assert.equal(formatDuration(null), '—');
  assert.equal(formatDuration(undefined), '—');
});

test('T5.10 under an hour -> m:ss with two-digit seconds', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(7), '0:07');
  assert.equal(formatDuration(187), '3:07');
});

test('T5.11 boundary: 59 s, 60 s, 3599 s, 3600 s', () => {
  assert.equal(formatDuration(59), '0:59');
  assert.equal(formatDuration(60), '1:00');
  assert.equal(formatDuration(3599), '59:59');
  assert.equal(formatDuration(3600), '1:00:00');
});

test('T5.12 an hour or more -> h:mm:ss with two-digit minutes', () => {
  assert.equal(formatDuration(3723), '1:02:03');
  assert.equal(formatDuration(93600), '26:00:00');
});

test('T5.13 parse then format round trip: PT1H2M3S -> "1:02:03"', () => {
  assert.equal(formatDuration(parseDuration('PT1H2M3S')), '1:02:03');
});

// --- formatDate and formatCount --------------------------------------------

test('T5.14 formatDate keeps the date part as written (no time zone shift)', () => {
  assert.equal(formatDate('2021-03-14T09:26:53Z'), '2021-03-14');
  assert.equal(formatDate('2021-03-14T23:59:59Z'), '2021-03-14');
});

test('T5.15 formatDate with no date -> "—"', () => {
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate(''), '—');
});

test('T5.16 formatCount: small numbers unchanged, large ones grouped for the locale', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(42), '42');
  assert.equal(formatCount(5000), (5000).toLocaleString());
  assert.notEqual(formatCount(5000), '5000', 'expected a thousands separator');
});