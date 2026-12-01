/**
 * Presentation: GIS and OAuth view control only. The flow control layer passes
 * logic implmentation to this layer by binding functions to DOM elements.
 * Listen for DOM events and call logic implementation, but never implement it.
 * No app control, logic implementation in this layer.
 */

/**
 * Creates the view control and listens for auth-related DOM events.
 * 
 * @param {Document} root the global HTML object
 * @return {object} members are interface funtions that can be called by the
 *                  app controller
 */
export function createAuthView(root = document) {
  // Select auth-related DOM elements
  const loginBtn = root.querySelector('#login-btn');
  const logoutBtn = root.querySelector('#logout-btn');
  const statusEl = root.querySelector('#status');

  /**
   * Shows a status message. Problems are marked with data-tone="error" so the
   * stylesheet can make them stand out; every other message clears the mark.
   *
   * @param {string} text message to show
   * @param {''|'error'} [tone] '' for normal messages, 'error' for problems
   */
  function setStatus(text, tone = '') {
    statusEl.textContent = text;        // textContent avoids injection attacks
    if (tone) {
      statusEl.dataset.tone = tone;
    } else {
      delete statusEl.dataset.tone;
    }
  }

  /**
   * Updates auth-related DOM elements.
   * 
   * @param {object} elements DOM elements selected from root HTML
   */
  function render({ status, login, logout, canLogin = true, tone = '' }) {
    setStatus(status, tone);
    loginBtn.hidden = !login;
    loginBtn.disabled = !canLogin;
    logoutBtn.hidden = !logout;
  }

  // Return interface functions
  return {
    /**
     * Binds sign-in, -out logic implementation to sign-in, -out DOM elements.
     */
    bind({ onSignIn, onSignOut }) {
      loginBtn.addEventListener('click', () => onSignIn());
      logoutBtn.addEventListener('click', () => onSignOut());
    },

    /**
     * Shows GIS unavailable (e.g. the script did not load with browser).
     */
    showUnavailable() {
      render({
        status: 'Could not load Google sign-in. Check your connection or content blocker, then reload.',
        login: true,
        canLogin: false,
        logout: false,
        tone: 'error',
      });
    },

    /**
     * Shows GIS available and prompts login.
     */
    showReady() {
      render({ status: 'Ready. Click "Sign in with Google".', login: true, logout: false });
    },

    /**
     * Shows OAuth request success and attempting to connect to YT.
     */
    showChecking() {
      render({ status: 'Signed in. Checking YouTube connection…', login: false, logout: true });
    },

    /**
     * Shows YT connection success.
     * 
     * @param {string} channelTitle user's channel
     */
    showConnected(channelTitle) {
      render({ status: `Connected as ${channelTitle}.`, login: false, logout: true });
    },

    /**
     * Shows OAuth request success but YT connection failure (no channel).
     */
    showNoChannel() {
      render({
        status: 'Signed in, but this Google account has no YouTube channel.',
        login: false,
        logout: true,
      });
    },

    /**
     * Shows sign-out success (e.g. user-prompted, connection expired).
     * 
     * @param {string} message sign-out confirmation message with reason
     * @param {''|'error'} [tone] 'error' when the user was signed out by a
     *                            problem (e.g. expired session)
     */
    showSignedOut(message = 'Signed out.', tone = '') {
      render({ status: message, login: true, logout: false, tone });
    },

    /**
     * Shows that sign-in worked but YouTube could not be reached (e.g. quota
     * exceeded, no internet). Buttons stay as they are: the user is signed in.
     *
     * @param {string} message error details
     */
    showConnectionError(message) {
      setStatus(`Signed in, but could not reach YouTube: ${message}`, 'error');
    },

    /**
     * Shows a status message without changing which buttons are available.
     * Converts common auth errors (e.g. popup_closed due to browser blocking
     * popups) into helpful messages.
     * 
     * @param {string} reason auth error type (e.g. popup_closed); chosen by
     *                        GIS
     */
    showError(reason) {
      const messages = {
        popup_closed: 'The sign-in window closed. If you just approved access, click "Sign in with Google" again to finish.',
        popup_failed_to_open: 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
      };
      // Closing the window is the user's own choice, so it is not shown as a problem
      const tone = reason === 'popup_closed' ? '' : 'error';
      setStatus(messages[reason] ?? `Sign-in failed: ${reason}`, tone);
    },
  };
}