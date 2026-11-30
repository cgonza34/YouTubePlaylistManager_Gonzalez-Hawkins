/**
 * TEST PLAN 1 - Unit test (logic + boundaries) of data/auth.js
 * Checks how the app gets, checks, and throws away the Google sign-in pass
 * ("access token"), using a pretend Google library and a pretend clock.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeGoogle, removeFakeGoogle } from './fakes.js';
import {
  isAuthLibraryLoaded, initAuth, signIn, isSignedIn, getToken, expireToken, signOut,
} from '../data/auth.js';
import { CLIENT_ID, SCOPES } from '../config.js';

// Pretend clock: tests set `now` instead of waiting for real time to pass.
const realDateNow = Date.now;
let now;
let google;
let events;

beforeEach(() => {
  now = 1_000_000;
  Date.now = () => now;
  google = installFakeGoogle();
  events = [];
  initAuth(() => events.push('signedIn'), (reason) => events.push(`error:${reason}`));
});

afterEach(() => {
  expireToken();            // reset the module's private token between tests
  removeFakeGoogle();
  Date.now = realDateNow;
});

test('T1.1 library check: false when the Google script never loaded', () => {
  removeFakeGoogle();
  assert.equal(isAuthLibraryLoaded(), false);
});

test('T1.2 library check: false when `google` exists but has no oauth2 part', () => {
  globalThis.google = { accounts: {} };
  assert.equal(isAuthLibraryLoaded(), false);
});

test('T1.3 library check: true when the Google script loaded', () => {
  assert.equal(isAuthLibraryLoaded(), true);
});

test('T1.4 initAuth hands Google the app ID and the read-only permission', () => {
  assert.equal(google.settings.client_id, CLIENT_ID);
  assert.equal(google.settings.scope, 'https://www.googleapis.com/auth/youtube.readonly');
  assert.equal(SCOPES, google.settings.scope);
});

test('T1.5 signIn asks Google to open the popup', () => {
  signIn();
  assert.equal(google.popupRequests, 1);
});

test('T1.6 before signing in: not signed in, no token handed out', () => {
  assert.equal(isSignedIn(), false);
  assert.equal(getToken(), null);
});

test('T1.7 Google approves: token is saved and onSignedIn runs', () => {
  google.approve('abc', '3599');
  assert.deepEqual(events, ['signedIn']);
  assert.equal(isSignedIn(), true);
  assert.equal(getToken(), 'abc');
});

test('T1.8 boundary: 61 seconds left -> still signed in', () => {
  google.approve('abc', '3600');           // expires at now + 3,600,000 ms
  now += 3_600_000 - 61_000;
  assert.equal(isSignedIn(), true);
  assert.equal(getToken(), 'abc');
});

test('T1.9 boundary: exactly 60 seconds left -> treated as signed out', () => {
  google.approve('abc', '3600');
  now += 3_600_000 - 60_000;
  assert.equal(isSignedIn(), false);
  assert.equal(getToken(), null);
});

test('T1.10 boundary: token past its expiry -> signed out', () => {
  google.approve('abc', '3600');
  now += 3_600_000 + 1;
  assert.equal(isSignedIn(), false);
  assert.equal(getToken(), null);
});

test('T1.11 user clicks "Cancel"/denies: error reported, nothing saved', () => {
  google.deny('access_denied');
  assert.deepEqual(events, ['error:access_denied']);
  assert.equal(isSignedIn(), false);
});

test('T1.12 popup closed or blocked: error type passed through', () => {
  google.failPopup('popup_closed');
  google.failPopup('popup_failed_to_open');
  assert.deepEqual(events, ['error:popup_closed', 'error:popup_failed_to_open']);
});

test('T1.13 expireToken forgets the token WITHOUT revoking access at Google', () => {
  google.approve('abc');
  expireToken();
  assert.equal(isSignedIn(), false);
  assert.deepEqual(google.revoked, []);
});

test('T1.14 signOut revokes the token at Google, then forgets it', () => {
  google.approve('abc');
  signOut();
  assert.deepEqual(google.revoked, ['abc']);
  assert.equal(isSignedIn(), false);
  assert.equal(getToken(), null);
});

test('T1.15 signOut while already signed out does not contact Google', () => {
  signOut();
  assert.deepEqual(google.revoked, []);
});
