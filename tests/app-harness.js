/**
 * Starts the real app on a pretend page, wired exactly like main.js:
 * the same view factories, the same service factory, the same createApp call.
 * (main.js itself can't be imported in a test because it waits for a real
 * browser "load" event.) If main.js changes, update this file to match.
 */
import { createApp } from '../app.js';
import { createAuthView } from '../ui/authView.js';
import { createPlaylistListView } from '../ui/playlistListView.js';
import { createVideoListView } from '../ui/videoListView.js';
import { createPlaylistService } from '../services/playlistService.js';

export function startApp(page) {
  const views = {
    auth: createAuthView(page.root),
    playlists: createPlaylistListView(page.root),
    videos: createVideoListView(page.root),
  };
  const services = {
    playlists: createPlaylistService(),
  };
  createApp({ views, services }).start();
}
