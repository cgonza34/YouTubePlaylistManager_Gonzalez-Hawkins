# YouTube Playlist Manager

A small web app for browsing your own YouTube playlists. Sign in with Google, pick a playlist, and see every video in one list with its title, uploader, upload date and length. Search the list with your browser's Find (Cmd+F on Mac, Ctrl+F on Windows).

UCCS CS 3300 Semester Team Project. Team: Christian Gonzalez, Morgan Hawkins.

## Before you start (TAs and graders, please read)

Sign-in only works for Google accounts our Google project allows, and only from the web addresses we registered. Choose **one** of these two options.

### Option A: use our Google project (easiest)

1. **Ask to be added as a test user.** Send your Google account email to Christian Gonzalez or Morgan Hawkins. Our Google project is in testing mode, so Google refuses sign-in for accounts that are not on its test-user list.
2. **Open the app in your browser of choice through the [GitHub pages](https://cgonza34.github.io/YouTubePlaylistManager_Gonzalez-Hawkins/).** If you choose to serve the app's files on your own device through localhost, use exactly `http://localhost:8000`. Any other address (another port, `127.0.0.1`, or opening `index.html` by double-clicking it) shows Google's **Error 400: origin_mismatch**.

### Option B: use your own Google project (no need to contact us)

Use this if you fork the repository, or if you cannot wait to be added as a test user. Creating your own Google project ensures you won't need to share a daily YouTube API quota with other registered test users. It takes about 10 minutes and is free.

1. **Fork or download** this repository.
2. Go to the [Google Cloud Console](https://console.cloud.google.com/) and **create a new project** (any name).
3. **Turn on the YouTube API:** go to *APIs & Services → Library*, search for **YouTube Data API v3**, and click **Enable**.
4. **Set up the sign-in screen:** go to the OAuth consent screen (called *Google Auth Platform* in newer versions of the console). Choose **External**, fill in an app name and your email, and add **your own Google account as a test user**.
5. **Create the app's ID:** go to *Credentials* (or *Clients*) → **Create credentials → OAuth client ID**. Choose **Web application**. Under **Authorized JavaScript origins**, add `http://localhost:8000` and/or the GitHub pages where you forked the project to your personal repository. Click **Create** and copy the **Client ID**. It ends in `.apps.googleusercontent.com`.
6. **Put your ID in the app:** open `config.js` and replace the value of `CLIENT_ID` with your Client ID. Keep the quotes.
7. Run the app as described below. Google may take a few minutes to accept a newly created ID.

A Client ID is not a secret, so it is safe to commit. **Never** put a *client secret* in this repository; the app does not need one.

## Requirements

- Any modern web browser (tested in Google Chrome and Safari on macOS)
- Python 3, used only when serving the files locally (i.e. `http://localhost:8000`)
- A published YouTube account, registered under an email that is added to the list of test users (see Option A or B above)
- Optional, for the automated tests: Node.js 18 or newer

No installation or build step is needed. The app is plain HTML, CSS and JavaScript.

## How to use the app

- After signing in, the page shows **"Connected as <your channel>"** and your playlists on the left, each with its number of videos.
- Click a playlist to see its videos. Large playlists show a progress count while they load.
- Click a video title to open it on YouTube in a new tab.
- Videos that were made private or deleted by their uploader are shown dimmed, without a link.
- Problems (for example, YouTube's daily limit being reached) appear in red with a ⚠ sign and say what went wrong.
- Click **Sign out** to sign out. This also clears all loaded playlists and videos from the page.

## How to run the automated tests

The `tests` folder contains 91 automated tests. They use pretend versions of Google, YouTube and the web page, so they need no browser and no Google account.

```
cd tests
npm test
```

All tests should pass. The summary at the end shows the number passed and failed.

## Project structure

| Path | What it does |
| --- | --- |
| `index.html`, `styles.css` | The page and its layout (light and dark mode) |
| `main.js` | Starts the app when the page loads |
| `app.js` | Decides what happens after each click or response |
| `config.js` | Google client ID and the read-only YouTube permission |
| `errors.js` | Error types shared by the other files |
| `data/` | Talks to Google sign-in (`auth.js`) and the YouTube API (`api.js`) |
| `services/` | Turns YouTube's data into what the app needs, and remembers it until sign-out |
| `ui/` | Updates the page: sign-in status, playlist list, video table |
| `tests/` | Automated tests (see above) |

## Privacy

The app only asks for **read-only** access to YouTube. Your login credentials are handled through Google Identity Services and are not visible to the app. Your YouTube channel and playlist data are stored in the browser's memory only. Nothing is saved to disk or processed by an external database, and everything is cleared when you sign out or close the tab. Your session automatically expires and signs-out after 1 hour.

## License

Copyright (C) 2026 Christian Gonzalez and Morgan Hawkins.

This program is free software, licensed under the GNU General Public License version 3 (GPL-3.0). See the `LICENSE` file for the full text.
