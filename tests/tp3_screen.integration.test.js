/**
 * TEST PLAN 3 - Integration test (consistent user interactions) of
 *   app.js + ui/authView.js (+ every layer underneath)
 * Drives the whole app through a pretend web page and checks what the user
 * would see after each sign-in event: the status message and which buttons
 * show. Only Google, YouTube and the page are pretend; all project code is real.
 * Revised Nov 29, 2026: the app is now started exactly like main.js (with the
 * playlist and video parts added in the Nov 18 update).
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  installFakeGoogle, removeFakeGoogle, installFakeFetch, jsonResponse,
  makeFakePage, settle, channelReply,
} from './fakes.js';
import { startApp as startRealApp } from './app-harness.js';
import { expireToken } from '../data/auth.js';

let page;
let google;

/** What the user sees, in one object, so each test can compare it at once. */
function screen() {
  return {
    status: page.statusEl.textContent,
    loginShown: !page.loginBtn.hidden,
    loginClickable: !page.loginBtn.disabled,
    logoutShown: !page.logoutBtn.hidden,
  };
}

/** Starts the real app on the pretend page, wired the same way as main.js. */
function startApp() {
  startRealApp(page);
}

/** Click "Sign in", have Google approve, wait for the YouTube check. */
async function signInWith(youtubeReply) {
  installFakeFetch(youtubeReply);
  page.loginBtn.click();
  google.approve('tok-1');
  await settle();
}

beforeEach(() => {
  page = makeFakePage();
  google = installFakeGoogle();
});

afterEach(() => {
  expireToken();
  removeFakeGoogle();
  delete globalThis.fetch;
});

test('T3.1 Google script blocked/missing -> explains why; sign-in shown but not clickable', () => {
  removeFakeGoogle();
  startApp();
  assert.deepEqual(screen(), {
    status: 'Could not load Google sign-in. Check your connection or content blocker, then reload.',
    loginShown: true, loginClickable: false, logoutShown: false,
  });
});

test('T3.2 page loads normally -> "Ready", sign-in clickable, sign-out hidden', () => {
  startApp();
  assert.deepEqual(screen(), {
    status: 'Ready. Click "Sign in with Google".',
    loginShown: true, loginClickable: true, logoutShown: false,
  });
});

test('T3.3 clicking "Sign in" opens the Google popup', () => {
  startApp();
  page.loginBtn.click();
  assert.equal(google.popupRequests, 1);
});

test('T3.4 while YouTube is being checked -> "Checking..." and only sign-out shown', () => {
  startApp();
  installFakeFetch(() => new Promise(() => {}));   // YouTube never answers
  page.loginBtn.click();
  google.approve();
  assert.deepEqual(screen(), {
    status: 'Signed in. Checking YouTube connection…',
    loginShown: false, loginClickable: true, logoutShown: true,
  });
});

test('T3.5 sign in with a channel -> "Connected as <channel>."', async () => {
  startApp();
  await signInWith(() => jsonResponse(200, channelReply('Morgan Music')));
  assert.deepEqual(screen(), {
    status: 'Connected as Morgan Music.',
    loginShown: false, loginClickable: true, logoutShown: true,
  });
});

test('T3.6 sign in with an account that has no channel -> explains it', async () => {
  startApp();
  await signInWith(() => jsonResponse(200, { items: [] }));
  assert.equal(screen().status, 'Signed in, but this Google account has no YouTube channel.');
  assert.equal(screen().logoutShown, true);
});

test('T3.7 click "Sign out" -> "Signed out.", token revoked, sign-in shown again', async () => {
  startApp();
  await signInWith(() => jsonResponse(200, channelReply('Morgan Music')));
  page.logoutBtn.click();
  assert.deepEqual(google.revoked, ['tok-1']);
  assert.deepEqual(screen(), {
    status: 'Signed out.',
    loginShown: true, loginClickable: true, logoutShown: false,
  });
});

test('T3.8 user closes the popup -> friendly message, buttons unchanged', () => {
  startApp();
  page.loginBtn.click();
  google.failPopup('popup_closed');
  assert.deepEqual(screen(), {
    status: 'The sign-in window closed. If you just approved access, click "Sign in with Google" again to finish.',
    loginShown: true, loginClickable: true, logoutShown: false,
  });
});

test('T3.9 browser blocks the popup -> tells user to allow pop-ups', () => {
  startApp();
  page.loginBtn.click();
  google.failPopup('popup_failed_to_open');
  assert.equal(screen().status,
    'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.');
});

test('T3.10 user denies access -> "Sign-in failed: access_denied"', () => {
  startApp();
  page.loginBtn.click();
  google.deny('access_denied');
  assert.equal(screen().status, 'Sign-in failed: access_denied');
  assert.equal(screen().loginShown, true);
});

test('T3.11 YouTube rejects the token (401) -> "session expired", back to sign-in', async () => {
  startApp();
  await signInWith(() => jsonResponse(401, {}));
  assert.deepEqual(screen(), {
    status: 'Your session expired. Please sign in again.',
    loginShown: true, loginClickable: true, logoutShown: false,
  });
});

test('T3.12 can sign in again after signing out', async () => {
  startApp();
  await signInWith(() => jsonResponse(200, channelReply('First')));
  page.logoutBtn.click();
  await signInWith(() => jsonResponse(200, channelReply('Second')));
  assert.equal(screen().status, 'Connected as Second.');
});

// The next two tests found defect DEF-1 (failed Nov 17 and Nov 29; fixed
// Nov 29 by adding authView.showConnectionError). They now guard against the
// bug coming back. Sign-in already succeeded in both cases, so the message
// must not say "Sign-in failed".

test('T3.13 YouTube quota error AFTER a good sign-in must not say "Sign-in failed"', async () => {
  startApp();
  await signInWith(() => jsonResponse(403, {
    error: { errors: [{ reason: 'quotaExceeded' }] },
  }));
  assert.doesNotMatch(screen().status, /^Sign-in failed/,
    `user saw: "${screen().status}"`);
});

test('T3.14 network failure AFTER a good sign-in must not say "Sign-in failed"', async () => {
  startApp();
  await signInWith(() => { throw new TypeError('Failed to fetch'); });
  assert.doesNotMatch(screen().status, /^Sign-in failed/,
    `user saw: "${screen().status}"`);
});

// ---------------------------------------------------------------------------
// Error marking (added Nov 30 with the interface polish): problems are marked
// with data-tone="error" so the page shows them in red with a warning sign.
// ---------------------------------------------------------------------------

test('T3.15 sign-in problems are marked as errors; normal messages are not', async () => {
  startApp();
  assert.equal(page.statusEl.dataset.tone, undefined, '"Ready" is a normal message');

  page.loginBtn.click();
  google.deny('access_denied');
  assert.equal(page.statusEl.dataset.tone, 'error', 'denied access is a problem');

  page.loginBtn.click();
  google.failPopup('popup_closed');
  assert.equal(page.statusEl.dataset.tone, undefined, 'closing the window is the user\'s own choice');

  await signInWith(() => jsonResponse(200, channelReply('Morgan Music')));
  assert.equal(page.statusEl.dataset.tone, undefined, '"Connected as" is a normal message');
});

test('T3.16 YouTube problems after sign-in, an expired session and a blocked script are marked as errors', async () => {
  removeFakeGoogle();
  startApp();
  assert.equal(page.statusEl.dataset.tone, 'error', 'Google script blocked');

  page = makeFakePage();
  google = installFakeGoogle();
  startApp();
  await signInWith(() => jsonResponse(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }));
  assert.equal(page.statusEl.dataset.tone, 'error', 'quota error after sign-in');

  page = makeFakePage();
  google = installFakeGoogle();
  startApp();
  await signInWith(() => jsonResponse(401, {}));
  assert.equal(page.statusEl.dataset.tone, 'error', 'session expired');
});
