/**
 * TEST PLAN 2 - Integration test (interface) of
 *   services/accountService.js -> data/api.js -> data/auth.js
 * Checks that the three files pass the token, the request, and the answer
 * between each other correctly, using a pretend YouTube server.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  installFakeGoogle, removeFakeGoogle, installFakeFetch, jsonResponse,
  brokenBodyResponse, channelReply,
} from './fakes.js';
import { initAuth, getToken, expireToken } from '../data/auth.js';
import { getAccountSummary } from '../services/accountService.js';
import { AuthError, ApiError } from '../errors.js';

let google;

beforeEach(() => {
  google = installFakeGoogle();
  initAuth(() => {}, () => {});
  google.approve('tok-1');                   // start every test signed in
});

afterEach(() => {
  expireToken();
  removeFakeGoogle();
  delete globalThis.fetch;
});

test('T2.1 sends the right request: channels URL, read-only params, Bearer token', async () => {
  const calls = installFakeFetch(() => jsonResponse(200, channelReply('Morgan Music')));
  await getAccountSummary();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer tok-1');
});

test('T2.2 account with a channel -> { hasChannel: true, channelTitle }', async () => {
  installFakeFetch(() => jsonResponse(200, channelReply('Morgan Music')));
  assert.deepEqual(await getAccountSummary(), { hasChannel: true, channelTitle: 'Morgan Music' });
});

test('T2.3 account with no channel (empty items list) -> { hasChannel: false }', async () => {
  installFakeFetch(() => jsonResponse(200, { items: [] }));
  assert.deepEqual(await getAccountSummary(), { hasChannel: false });
});

test('T2.4 account with no channel (items missing entirely) -> { hasChannel: false }', async () => {
  installFakeFetch(() => jsonResponse(200, { kind: 'youtube#channelListResponse' }));
  assert.deepEqual(await getAccountSummary(), { hasChannel: false });
});

test('T2.5 not signed in -> AuthError, and YouTube is never contacted', async () => {
  expireToken();
  const calls = installFakeFetch(() => jsonResponse(200, channelReply('x')));
  await assert.rejects(getAccountSummary(), AuthError);
  assert.equal(calls.length, 0);
});

test('T2.6 YouTube rejects the token (401) -> AuthError and the token is forgotten', async () => {
  installFakeFetch(() => jsonResponse(401, { error: { status: 'UNAUTHENTICATED' } }));
  await assert.rejects(getAccountSummary(), AuthError);
  assert.equal(getToken(), null);
});

test('T2.7 quota used up (403 quotaExceeded) -> ApiError with status and reason', async () => {
  installFakeFetch(() => jsonResponse(403, {
    error: { status: 'PERMISSION_DENIED', errors: [{ reason: 'quotaExceeded' }] },
  }));
  await assert.rejects(getAccountSummary(), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 403);
    assert.equal(err.reason, 'quotaExceeded');
    assert.equal(err.message, 'YouTube API error 403 (quotaExceeded)');
    return true;
  });
  assert.equal(getToken(), 'tok-1', 'a quota error must not sign the user out');
});

test('T2.8 error body with only a status field -> reason falls back to that status', async () => {
  installFakeFetch(() => jsonResponse(403, { error: { status: 'PERMISSION_DENIED' } }));
  await assert.rejects(getAccountSummary(), { name: 'ApiError', reason: 'PERMISSION_DENIED' });
});

test('T2.9 error body that is not JSON (500) -> ApiError with reason "unknown"', async () => {
  installFakeFetch(() => brokenBodyResponse(500));
  await assert.rejects(getAccountSummary(), { name: 'ApiError', status: 500, reason: 'unknown' });
});

test('T2.10 no internet (fetch itself fails) -> the raw network error reaches the caller', async () => {
  installFakeFetch(() => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(getAccountSummary(), { name: 'TypeError', message: 'Failed to fetch' });
});
