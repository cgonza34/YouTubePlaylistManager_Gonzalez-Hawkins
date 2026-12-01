/**
 * TEST PLAN 7 - Integration test (consistent user interactions) of
 *   app.js + ui/playlistListView.js + ui/videoListView.js (+ every layer below)
 * Signs in on a pretend page, then clicks through playlists and checks what
 * the user would see: the playlist buttons, the video table, the status
 * messages, and what happens on errors, switching playlists and signing out.
 * Only Google, YouTube and the page are pretend; all project code is real.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  installFakeGoogle, removeFakeGoogle, installFakeFetch, jsonResponse, makeFakePage,
  settle, channelReply, youtubeRouter, paged, durationsFrom, playlistItem, videoItem,
  privateVideoItem,
} from './fakes.js';
import { startApp } from './app-harness.js';
import { expireToken } from '../data/auth.js';

let page;
let google;

/** A normal account: channel "Morgan Music", playlists Gym (2 videos) and Study (1). */
const normalAccount = {
  channels: () => jsonResponse(200, channelReply('Morgan Music')),
  playlists: paged([[playlistItem('PL-gym', 'Gym', 2), playlistItem('PL-study', 'Study', 1)]]),
  playlistItems: (params) => ({
    'PL-gym': paged([[
      videoItem('v1', 'Warm Up Mix', 'DJ One', '2020-01-02T10:00:00Z'),
      videoItem('v2', 'Cool Down', 'DJ Two', '2019-05-06T10:00:00Z'),
    ]]),
    'PL-study': paged([[videoItem('v3', 'Lo-fi Beats', 'Chill Channel', '2018-07-08T10:00:00Z')]]),
  })[params.playlistId](params),
  videos: durationsFrom({ v1: 'PT3M7S', v2: 'PT1H2M3S', v3: 'PT45S' }),
};

/** Start the app, click Sign in, have Google approve, wait for loading. */
async function signIn(routes = normalAccount) {
  const calls = installFakeFetch(youtubeRouter(routes));
  startApp(page);
  page.loginBtn.click();
  google.approve('tok-1');
  await settle();
  return calls;
}

function playlistButtons() {
  return page.playlistList.querySelectorAll('button');
}

/** Each video row as the text of its four cells. */
function videoRows() {
  return page.videoList.children.map((row) => row.children.map((cell) => cell.textContent));
}

async function openPlaylist(index) {
  playlistButtons()[index].click();
  await settle();
}

/** A promise the test can resolve later, to make YouTube answer "slowly". */
function later() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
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

test('T7.1 before signing in -> playlist and video sections are hidden', () => {
  installFakeFetch(youtubeRouter(normalAccount));
  startApp(page);
  assert.equal(page.playlistsSection.hidden, true);
  assert.equal(page.videosSection.hidden, true);
});

test('T7.2 while playlists load -> "Loading playlists…"', async () => {
  await signIn({ ...normalAccount, playlists: () => new Promise(() => {}) });
  assert.equal(page.playlistsSection.hidden, false);
  assert.equal(page.playlistsStatus.textContent, 'Loading playlists…');
});

test('T7.3 after sign-in -> one button per playlist, with its video count', async () => {
  await signIn();
  assert.equal(page.statusEl.textContent, 'Connected as Morgan Music.');
  assert.deepEqual(playlistButtons().map((b) => b.textContent), ['Gym (2)', 'Study (1)']);
  assert.equal(page.playlistsStatus.textContent, '');
  assert.equal(page.videosSection.hidden, true, 'no playlist is open yet');
});

test('T7.4 account with no playlists -> "No playlists found."', async () => {
  await signIn({ ...normalAccount, playlists: paged([[]]) });
  assert.equal(page.playlistsStatus.textContent, 'No playlists found.');
  assert.equal(playlistButtons().length, 0);
});

test('T7.5 click a playlist -> its videos in a table: title, uploader, date, length', async () => {
  await signIn();
  await openPlaylist(0);

  assert.equal(page.videosSection.hidden, false);
  assert.equal(page.videosTitle.textContent, 'Gym');
  assert.equal(page.videosTable.hidden, false);
  assert.deepEqual(videoRows(), [
    ['Warm Up Mix', 'DJ One', '2020-01-02', '3:07'],
    ['Cool Down', 'DJ Two', '2019-05-06', '1:02:03'],
  ]);
  assert.equal(page.videosStatus.textContent,
    '2 videos. Press Ctrl+F (Cmd+F on Mac) to search this list.');
});

test('T7.6 each available title links to the video on YouTube, opening a new tab', async () => {
  await signIn();
  await openPlaylist(0);
  const link = page.videoList.children[0].children[0].children[0];
  assert.equal(link.tagName, 'A');
  assert.equal(link.href, 'https://www.youtube.com/watch?v=v1');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
});

test('T7.7 the clicked playlist is marked as selected, and only that one', async () => {
  await signIn();
  await openPlaylist(0);
  await openPlaylist(1);
  const [gym, study] = playlistButtons();
  assert.equal(gym.getAttribute('aria-current'), null);
  assert.equal(study.getAttribute('aria-current'), 'true');
  assert.equal(page.videosTitle.textContent, 'Study');
});

test('T7.8 while a big playlist loads -> progress count, table hidden', async () => {
  const pageOne = Array.from({ length: 50 }, (_, i) => videoItem(`v${i}`, `Video ${i}`));
  await signIn({
    ...normalAccount,
    playlists: paged([[playlistItem('PL-big', 'Big', 70)]]),
    playlistItems: (params) => (params.pageToken
      ? new Promise(() => {})                        // page 2 never arrives
      : jsonResponse(200, { items: pageOne, nextPageToken: 'page2' })),
  });
  await openPlaylist(0);
  assert.equal(page.videosStatus.textContent,
    'Loading videos… 50 of 70 (the list appears when loading finishes)');
  assert.equal(page.videosTable.hidden, true);
});

test('T7.9 private/deleted video -> dimmed row, no link, counted in the status', async () => {
  await signIn({
    ...normalAccount,
    playlistItems: paged([[videoItem('v1', 'Song'), privateVideoItem('gone1')]]),
    videos: durationsFrom({ v1: 'PT4M' }),
  });
  await openPlaylist(0);
  const [okRow, goneRow] = page.videoList.children;
  assert.equal(okRow.className, 'video-row');
  assert.equal(goneRow.className, 'video-row unavailable');
  assert.equal(goneRow.children[0].children.length, 0, 'no link for an unavailable video');
  assert.deepEqual(videoRows()[1], ['Private video', '—', '—', '—']);
  assert.equal(page.videosStatus.textContent,
    '2 videos (1 unavailable: likely private or deleted). Press Ctrl+F (Cmd+F on Mac) to search this list.');
});

test('T7.10 empty playlist -> "This playlist is empty."', async () => {
  await signIn({ ...normalAccount, playlistItems: paged([[]]) });
  await openPlaylist(0);
  assert.equal(page.videosStatus.textContent, 'This playlist is empty.');
  assert.equal(page.videosTable.hidden, true);
});

test('T7.11 switching playlists mid-load -> the slow first playlist never replaces the second', async () => {
  const slowGym = later();
  await signIn({
    ...normalAccount,
    playlistItems: (params) => (params.playlistId === 'PL-gym'
      ? slowGym.promise.then(() => jsonResponse(200, { items: [videoItem('v1', 'Warm Up Mix')] }))
      : jsonResponse(200, { items: [videoItem('v3', 'Lo-fi Beats')] })),
  });
  await openPlaylist(0);                             // Gym starts loading, slowly
  await openPlaylist(1);                             // user switches to Study
  slowGym.release();                                 // Gym's answer finally arrives
  await settle();

  assert.equal(page.videosTitle.textContent, 'Study');
  assert.deepEqual(videoRows().map((row) => row[0]), ['Lo-fi Beats']);
});

test('T7.12 sign out -> playlists and videos hidden and emptied', async () => {
  await signIn();
  await openPlaylist(0);
  page.logoutBtn.click();

  assert.equal(page.playlistsSection.hidden, true);
  assert.equal(page.videosSection.hidden, true);
  assert.equal(playlistButtons().length, 0);
  assert.equal(page.videoList.children.length, 0);
});

test('T7.13 sign out, sign in again -> playlists are fetched fresh (private data not kept)', async () => {
  const calls = await signIn();
  page.logoutBtn.click();
  page.loginBtn.click();
  google.approve('tok-2');
  await settle();

  const playlistRequests = calls.filter((c) => new URL(c.url).pathname.endsWith('/playlists'));
  assert.equal(playlistRequests.length, 2);
  assert.equal(playlistButtons().length, 2);
});

test('T7.14 quota error loading playlists -> shown in the playlist section, still signed in', async () => {
  await signIn({
    ...normalAccount,
    playlists: () => jsonResponse(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }),
  });
  assert.equal(page.playlistsStatus.textContent, 'YouTube API error 403 (quotaExceeded)');
  assert.equal(page.statusEl.textContent, 'Connected as Morgan Music.');
  assert.equal(page.logoutBtn.hidden, false);
});

test('T7.15 quota error loading videos -> shown in the video section, table hidden', async () => {
  await signIn({
    ...normalAccount,
    videos: () => jsonResponse(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }),
  });
  await openPlaylist(0);
  assert.equal(page.videosStatus.textContent, 'YouTube API error 403 (quotaExceeded)');
  assert.equal(page.videosTable.hidden, true);
});

test('T7.16 token rejected (401) while loading videos -> session expired, data hidden', async () => {
  await signIn({ ...normalAccount, playlistItems: () => jsonResponse(401, {}) });
  await openPlaylist(0);
  assert.equal(page.statusEl.textContent, 'Your session expired. Please sign in again.');
  assert.equal(page.loginBtn.hidden, false);
  assert.equal(page.playlistsSection.hidden, true);
  assert.equal(page.videosSection.hidden, true);
});

// ---------------------------------------------------------------------------
// Error marking (added Nov 30 with the interface polish)
// ---------------------------------------------------------------------------

test('T7.17 playlist and video load errors are marked as errors; normal messages are not', async () => {
  await signIn({
    ...normalAccount,
    videos: () => jsonResponse(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }),
  });
  assert.equal(page.playlistsStatus.dataset.tone, undefined, 'playlists loaded normally');
  await openPlaylist(0);
  assert.equal(page.videosStatus.dataset.tone, 'error');

  page = makeFakePage();
  google = installFakeGoogle();
  await signIn({
    ...normalAccount,
    playlists: () => jsonResponse(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }),
  });
  assert.equal(page.playlistsStatus.dataset.tone, 'error');
});

test('T7.18 the error mark is cleared when the next message is normal', async () => {
  let failVideos = true;
  await signIn({
    ...normalAccount,
    videos: (params) => (failVideos
      ? jsonResponse(403, { error: { errors: [{ reason: 'quotaExceeded' }] } })
      : durationsFrom({ v1: 'PT3M7S', v2: 'PT1H2M3S', v3: 'PT45S' })(params)),
  });
  await openPlaylist(0);
  assert.equal(page.videosStatus.dataset.tone, 'error');

  failVideos = false;
  await openPlaylist(1);
  assert.equal(page.videosStatus.dataset.tone, undefined);
  assert.match(page.videosStatus.textContent, /^1 video\./, 'one video is "1 video", not "1 videos"');
});
