/**
 * Test helpers ("fakes"). The real app needs three things a test can't use:
 *   1. Google's sign-in library (the global `google` object)
 *   2. The real YouTube servers (reached with `fetch`)
 *   3. A real web page (buttons and the status line)
 * Each helper below builds a pretend version we fully control.
 */

/**
 * Pretend Google sign-in library. It remembers the settings the app gave it,
 * so a test can later "play Google" and fire the callbacks by hand.
 */
export function installFakeGoogle() {
  const fake = {
    settings: null,          // what the app passed to initTokenClient
    popupRequests: 0,        // how many times the app asked for the popup
    revoked: [],             // tokens the app asked Google to revoke

    // Test-only helpers: act like Google answering the popup
    approve(token = 'fake-token-123', expiresIn = '3599') {
      fake.settings.callback({ access_token: token, expires_in: expiresIn });
    },
    deny(error = 'access_denied') {
      fake.settings.callback({ error });
    },
    failPopup(type = 'popup_closed') {
      fake.settings.error_callback({ type });
    },
  };

  globalThis.google = {
    accounts: {
      oauth2: {
        initTokenClient(settings) {
          fake.settings = settings;
          return { requestAccessToken() { fake.popupRequests += 1; } };
        },
        revoke(token, done) {
          fake.revoked.push(token);
          done();
        },
      },
    },
  };
  return fake;
}

export function removeFakeGoogle() {
  delete globalThis.google;
}

/**
 * Pretend YouTube. `handler` decides what each request gets back.
 * Every request is recorded so tests can check the URL and headers.
 */
export function installFakeFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options);
  };
  return calls;
}

/** Builds a pretend HTTP response with a JSON body. */
export function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async json() { return body; },
  };
}

/** Builds a pretend HTTP response whose body is NOT valid JSON. */
export function brokenBodyResponse(status) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async json() { throw new SyntaxError('Unexpected token < in JSON'); },
  };
}

/**
 * A tiny pretend version of a web page element. It supports only what the
 * app's view files use: children, text, hidden/disabled, attributes,
 * data-* values, click listeners (with bubbling to parents), and simple
 * selectors like "#status", "button[data-index]" and "button[aria-current]".
 */
class FakeElement {
  constructor(tagName, doc) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = doc;
    this.parent = null;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.listeners = [];
    this.hidden = false;
    this.disabled = false;
    this.className = '';
    this.id = '';
    this.ownText = '';
  }

  get textContent() {
    return this.ownText + this.children.map((child) => child.textContent).join('');
  }

  set textContent(text) {
    this.ownText = String(text);
    this.children = [];
  }

  append(...nodes) {
    for (const node of nodes) {
      // A "document fragment" is a temporary holder: its children move over
      const moving = node.tagName === '#FRAGMENT' ? node.children.splice(0) : [node];
      for (const child of moving) {
        child.parent = this;
        this.children.push(child);
      }
    }
  }

  replaceChildren(...nodes) {
    this.ownText = '';
    this.children = [];
    this.append(...nodes);
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }

  addEventListener(type, fn) {
    if (type === 'click') this.listeners.push(fn);
  }

  /** Clicks this element; the click "bubbles" up through every parent. */
  click() {
    const event = { target: this };
    for (let el = this; el; el = el.parent) el.listeners.forEach((fn) => fn(event));
  }

  matches(selector) {
    const [, tag, id, attr] = /^([a-z]+)?(?:#([\w-]+))?(?:\[([\w-]+)\])?$/.exec(selector);
    if (tag && this.tagName !== tag.toUpperCase()) return false;
    if (id && this.id !== id) return false;
    if (attr) {
      const has = attr.startsWith('data-')
        ? attr.slice(5) in this.dataset
        : attr in this.attributes;
      if (!has) return false;
    }
    return true;
  }

  closest(selector) {
    for (let el = this; el; el = el.parent) if (el.matches(selector)) return el;
    return null;
  }

  querySelectorAll(selector) {
    const found = [];
    const walk = (el) => el.children.forEach((c) => { if (c.matches(selector)) found.push(c); walk(c); });
    walk(this);
    return found;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

/**
 * Pretend web page built to match index.html: same ids, same starting state
 * (login disabled, logout hidden, playlist/video sections hidden).
 * Returns the page plus shortcuts to the elements tests look at most.
 */
export function makeFakePage() {
  const doc = {
    createElement: (tag) => new FakeElement(tag, doc),
    createDocumentFragment: () => new FakeElement('#fragment', doc),
  };
  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(new FakeElement(tag, doc), props);
    e.append(...children);
    return e;
  };

  const body = el('body', {},
    el('header', {},
      el('h1', { ownText: 'YouTube Playlist Manager' }),
      el('p', { id: 'status' }),
      el('button', { id: 'login-btn', disabled: true, ownText: 'Sign in with Google' }),
      el('button', { id: 'logout-btn', hidden: true, ownText: 'Sign out' })),
    el('main', {},
      el('section', { id: 'playlists-section', hidden: true },
        el('h2', { ownText: 'Playlists' }),
        el('p', { id: 'playlists-status' }),
        el('ul', { id: 'playlist-list' })),
      el('section', { id: 'videos-section', hidden: true },
        el('h2', { id: 'videos-title' }),
        el('p', { id: 'videos-status' }),
        el('div', { id: 'videos-table', hidden: true }, el('ol', { id: 'video-list' })))));

  doc.querySelector = (selector) => body.querySelector(selector);
  const $ = (selector) => body.querySelector(selector);

  return {
    root: doc,
    $,
    loginBtn: $('#login-btn'),
    logoutBtn: $('#logout-btn'),
    statusEl: $('#status'),
    playlistsSection: $('#playlists-section'),
    playlistsStatus: $('#playlists-status'),
    playlistList: $('#playlist-list'),
    videosSection: $('#videos-section'),
    videosTitle: $('#videos-title'),
    videosStatus: $('#videos-status'),
    videosTable: $('#videos-table'),
    videoList: $('#video-list'),
  };
}

// ---------------------------------------------------------------------------
// Pretend YouTube that answers each kind of request differently
// ---------------------------------------------------------------------------

/**
 * Builds a fetch handler that sends each YouTube request to the matching
 * route by name ("channels", "playlists", "playlistItems", "videos").
 * Each route receives the request's parameters and returns a response.
 * A missing route answers 404, so an unexpected request is easy to spot.
 */
export function youtubeRouter(routes) {
  return (url) => {
    const { pathname, searchParams } = new URL(url);
    const name = pathname.split('/').pop();
    const route = routes[name];
    if (!route) return jsonResponse(404, { error: { status: 'NOT_FOUND' } });
    return route(Object.fromEntries(searchParams));
  };
}

/**
 * Splits a list into YouTube-style pages. The first request has no pageToken;
 * every page except the last says which token fetches the next one.
 */
export function paged(pages) {
  return (params) => {
    const index = params.pageToken ? Number(params.pageToken.replace('page', '')) - 1 : 0;
    const body = { items: pages[index] };
    if (index + 1 < pages.length) body.nextPageToken = `page${index + 2}`;
    return jsonResponse(200, body);
  };
}

/** Answers a "videos" request with durations, leaving out unknown IDs. */
export function durationsFrom(durationById) {
  return (params) => jsonResponse(200, {
    items: params.id.split(',')
      .filter((id) => id in durationById)
      .map((id) => ({ id, contentDetails: { duration: durationById[id] } })),
  });
}

/** One playlist as YouTube returns it. */
export function playlistItem(id, title, itemCount) {
  return { id, snippet: { title }, contentDetails: { itemCount } };
}

/** One video entry inside a playlist, as YouTube returns it. */
export function videoItem(videoId, title, uploader = 'Some Channel', uploadedAt = '2021-03-14T09:26:53Z') {
  return {
    snippet: { title, videoOwnerChannelTitle: uploader, resourceId: { videoId } },
    contentDetails: { videoPublishedAt: uploadedAt },
  };
}

/** A private/deleted video entry: placeholder title, no uploader or date. */
export function privateVideoItem(videoId) {
  return { snippet: { title: 'Private video', resourceId: { videoId } }, contentDetails: {} };
}

/** Lets pending `await`s inside the app finish before we check results. */
export function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A YouTube "channels" reply containing one channel with this title. */
export function channelReply(title) {
  return { items: [{ snippet: { title } }] };
}
