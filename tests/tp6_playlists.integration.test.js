/**
 * TEST PLAN 6 - Integration test (interface) of
 *   services/playlistService.js -> data/api.js -> data/auth.js
 * Checks that playlists and videos are fetched page by page, that durations
 * are merged in, that results are remembered (cached) and forgotten, and that
 * errors and cancelled loads are handled, using a pretend YouTube server.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  installFakeGoogle, removeFakeGoogle, installFakeFetch, jsonResponse,
  youtubeRouter, paged, durationsFrom, playlistItem, videoItem, privateVideoItem,
} from './fakes.js';
import { initAuth, expireToken } from '../data/auth.js';
import { fetchVideoDetailsBatch } from '../data/api.js';
import { createPlaylistService } from '../services/playlistService.js';
import { AuthError, ApiError } from '../errors.js';

let service;

/** Makes `count` videos with IDs v1, v2, ... and 3-minute durations. */
function makeVideos(count, start = 1) {
  const items = [];
  const durations = {};
  for (let n = start; n < start + count; n += 1) {
    items.push(videoItem(`v${n}`, `Video ${n}`));
    durations[`v${n}`] = 'PT3M';
  }
  return { items, durations };
}

/** The path and parameters of one recorded request, e.g. ['playlists', {...}]. */
function describe(call) {
  const { pathname, searchParams } = new URL(call.url);
  return [pathname.split('/').pop(), Object.fromEntries(searchParams)];
}

beforeEach(() => {
  const google = installFakeGoogle();
  initAuth(() => {}, () => {});
  google.approve('tok-1');                   // start every test signed in
  service = createPlaylistService();
});

afterEach(() => {
  expireToken();
  removeFakeGoogle();
  delete globalThis.fetch;
});

// --- Playlists ---------------------------------------------------------------

test('T6.1 one page of playlists -> app models, with a trimmed read-only request', async () => {
  const calls = installFakeFetch(youtubeRouter({
    playlists: paged([[playlistItem('PL1', 'Gym', 12), playlistItem('PL2', 'Study', 3)]]),
  }));
  const playlists = await service.getPlaylists();

  assert.deepEqual(playlists, [
    { id: 'PL1', title: 'Gym', videoCount: 12 },
    { id: 'PL2', title: 'Study', videoCount: 3 },
  ]);
  const [path, params] = describe(calls[0]);
  assert.equal(path, 'playlists');
  assert.equal(params.mine, 'true');
  assert.equal(params.maxResults, '50');
  assert.equal(params.part, 'snippet,contentDetails');
  assert.ok(params.fields.includes('items(id,snippet/title,contentDetails/itemCount)'));
  assert.equal('pageToken' in params, false, 'first request must not send a pageToken');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer tok-1');
});

test('T6.2 three pages of playlists -> all combined in order, tokens passed along', async () => {
  const calls = installFakeFetch(youtubeRouter({
    playlists: paged([
      [playlistItem('PL1', 'A', 1)],
      [playlistItem('PL2', 'B', 2)],
      [playlistItem('PL3', 'C', 3)],
    ]),
  }));
  const playlists = await service.getPlaylists();

  assert.deepEqual(playlists.map((p) => p.id), ['PL1', 'PL2', 'PL3']);
  assert.deepEqual(calls.map((c) => describe(c)[1].pageToken), [undefined, 'page2', 'page3']);
});

test('T6.3 playlist missing its title or count -> "(untitled)" and 0', async () => {
  installFakeFetch(youtubeRouter({ playlists: paged([[{ id: 'PL9' }]]) }));
  assert.deepEqual(await service.getPlaylists(), [{ id: 'PL9', title: '(untitled)', videoCount: 0 }]);
});

test('T6.4 asking for playlists twice -> YouTube is asked only once (cache)', async () => {
  const calls = installFakeFetch(youtubeRouter({ playlists: paged([[playlistItem('PL1', 'A', 1)]]) }));
  await service.getPlaylists();
  await service.getPlaylists();
  assert.equal(calls.length, 1);
});

test('T6.5 clear() (used on sign-out) -> the next request goes to YouTube again', async () => {
  const calls = installFakeFetch(youtubeRouter({ playlists: paged([[playlistItem('PL1', 'A', 1)]]) }));
  await service.getPlaylists();
  service.clear();
  await service.getPlaylists();
  assert.equal(calls.length, 2);
});

// --- Videos ------------------------------------------------------------------

test('T6.6 70-video playlist (2 pages) -> 70 videos in order, durations merged', async () => {
  const first = makeVideos(50, 1);
  const second = makeVideos(20, 51);
  installFakeFetch(youtubeRouter({
    playlistItems: paged([first.items, second.items]),
    videos: durationsFrom({ ...first.durations, ...second.durations }),
  }));
  const videos = await service.loadVideos('PL1');

  assert.equal(videos.length, 70);
  assert.equal(videos[0].title, 'Video 1');
  assert.equal(videos[69].title, 'Video 70');
  assert.deepEqual(videos[0], {
    id: 'v1', title: 'Video 1', uploader: 'Some Channel',
    uploadedAt: '2021-03-14T09:26:53Z', durationSeconds: 180, available: true,
  });
});

test('T6.7 durations are fetched once per page, at most 50 IDs, duplicates removed', async () => {
  const page1 = [...makeVideos(50, 1).items];
  const page2 = [videoItem('v51', 'X'), videoItem('v51', 'X again'), videoItem('v52', 'Y')];
  const calls = installFakeFetch(youtubeRouter({
    playlistItems: paged([page1, page2]),
    videos: durationsFrom({}),
  }));
  await service.loadVideos('PL1');

  const videoCalls = calls.map(describe).filter(([path]) => path === 'videos');
  assert.equal(videoCalls.length, 2);
  assert.equal(videoCalls[0][1].id.split(',').length, 50);
  assert.equal(videoCalls[1][1].id, 'v51,v52');
});

test('T6.8 private/deleted video -> kept in place, marked unavailable, no length', async () => {
  installFakeFetch(youtubeRouter({
    playlistItems: paged([[videoItem('v1', 'Song'), privateVideoItem('gone1')]]),
    videos: durationsFrom({ v1: 'PT4M' }),          // YouTube returns no details for gone1
  }));
  const [ok, gone] = await service.loadVideos('PL1');

  assert.equal(ok.available, true);
  assert.deepEqual(gone, {
    id: 'gone1', title: 'Private video', uploader: null,
    uploadedAt: null, durationSeconds: null, available: false,
  });
});

test('T6.9 reopening the same playlist -> no new requests (cache)', async () => {
  const calls = installFakeFetch(youtubeRouter({
    playlistItems: paged([[videoItem('v1', 'Song')]]),
    videos: durationsFrom({ v1: 'PT4M' }),
  }));
  await service.loadVideos('PL1');
  const before = calls.length;
  await service.loadVideos('PL1');
  assert.equal(calls.length, before);
});

test('T6.10 empty playlist -> [] and no duration request', async () => {
  const calls = installFakeFetch(youtubeRouter({ playlistItems: paged([[]]) }));
  assert.deepEqual(await service.loadVideos('PL1'), []);
  assert.deepEqual(calls.map((c) => describe(c)[0]), ['playlistItems']);
});

test('T6.11 progress is reported after each page, with the total when known', async () => {
  installFakeFetch(youtubeRouter({
    playlists: paged([[playlistItem('PL1', 'Big', 70)]]),
    playlistItems: paged([makeVideos(50, 1).items, makeVideos(20, 51).items]),
    videos: durationsFrom({}),
  }));
  await service.getPlaylists();                      // tells the service PL1 has 70 videos
  const progress = [];
  await service.loadVideos('PL1', { onProgress: (loaded, total) => progress.push([loaded, total]) });
  assert.deepEqual(progress, [[50, 70], [70, 70]]);
});

test('T6.12 progress total is null when the playlist size is unknown', async () => {
  installFakeFetch(youtubeRouter({ playlistItems: paged([[videoItem('v1', 'S')]]), videos: durationsFrom({}) }));
  const progress = [];
  await service.loadVideos('PL1', { onProgress: (loaded, total) => progress.push([loaded, total]) });
  assert.deepEqual(progress, [[1, null]]);
});

test('T6.13 cancelled load -> AbortError, nothing cached (next open refetches)', async () => {
  const load = new AbortController();
  const calls = installFakeFetch(youtubeRouter({
    playlistItems: (params) => {
      load.abort();                                  // user picks another playlist mid-load
      return paged([[videoItem('v1', 'S')], [videoItem('v2', 'T')]])(params);
    },
    videos: durationsFrom({}),
  }));
  await assert.rejects(service.loadVideos('PL1', { signal: load.signal }), { name: 'AbortError' });

  const before = calls.length;
  await service.loadVideos('PL1');
  assert.ok(calls.length > before, 'a cancelled load must not be cached');
});

test('T6.14 duration lookup hits quota (403) -> ApiError, nothing cached', async () => {
  const calls = installFakeFetch(youtubeRouter({
    playlistItems: paged([[videoItem('v1', 'S')]]),
    videos: () => jsonResponse(403, { error: { errors: [{ reason: 'quotaExceeded' }] } }),
  }));
  await assert.rejects(service.loadVideos('PL1'), (err) => err instanceof ApiError && err.reason === 'quotaExceeded');

  const before = calls.length;
  await assert.rejects(service.loadVideos('PL1'));
  assert.ok(calls.length > before, 'a failed load must not be cached');
});

test('T6.15 token rejected (401) while loading videos -> AuthError', async () => {
  installFakeFetch(youtubeRouter({ playlistItems: () => jsonResponse(401, {}) }));
  await assert.rejects(service.loadVideos('PL1'), AuthError);
});

test('T6.16 boundary: duration batch of 50 IDs is allowed, 51 is refused before any request', async () => {
  const calls = installFakeFetch(youtubeRouter({ videos: durationsFrom({}) }));
  const ids = (n) => Array.from({ length: n }, (_, i) => `v${i}`);

  await fetchVideoDetailsBatch(ids(50));
  assert.equal(calls.length, 1);
  await assert.rejects(fetchVideoDetailsBatch(ids(51)), RangeError);
  assert.equal(calls.length, 1);
});
