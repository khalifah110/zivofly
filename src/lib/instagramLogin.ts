import { startInstagramBusinessLogin } from './supabaseService';

/**
 * Real Instagram Business Login (Instagram API with Instagram Login).
 *
 * Opens Instagram in a popup so the connect wizard keeps its state. The
 * `instagram-oauth` edge function finishes the login and redirects the popup to
 * /instagram-connected, where `handleInstagramPopupReturn` (called from main.tsx)
 * hands the result back to this window and closes the popup.
 */

export const INSTAGRAM_POPUP_MESSAGE = 'zivofly-instagram-login';
const RETURN_PATH = '/instagram-connected';

export interface InstagramLoginResult {
  connectionId: string;
  username: string;
}

/** Runs inside the popup when Instagram has sent the user back. Returns true if handled. */
export function handleInstagramPopupReturn(): boolean {
  if (typeof window === 'undefined' || window.location.pathname !== RETURN_PATH) return false;
  const params = new URLSearchParams(window.location.search);
  const payload = {
    type: INSTAGRAM_POPUP_MESSAGE,
    status: params.get('status') || 'error',
    connectionId: params.get('connection_id') || '',
    username: params.get('username') || '',
    message: params.get('message') || '',
  };
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage(payload, window.location.origin);
    window.close();
    return true;
  }
  // Opened without a parent window: go back to the dashboard.
  window.location.replace('/dashboard');
  return true;
}

/**
 * Must be called directly from a click so the browser allows the popup.
 */
export function connectInstagramWithPopup(params: {
  workspaceId?: string | null;
  agentId?: string | null;
}): Promise<InstagramLoginResult> {
  const width = 520;
  const height = 720;
  const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2);
  const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2);
  const popup = window.open(
    'about:blank',
    'zivofly-instagram-login',
    `width=${width},height=${height},left=${left},top=${top}`
  );
  if (!popup) {
    return Promise.reject(
      new Error('Your browser blocked the Instagram window. Please allow popups and try again.')
    );
  }

  return new Promise<InstagramLoginResult>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      window.clearInterval(closedTimer);
      fn();
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.type !== INSTAGRAM_POPUP_MESSAGE) return;
      if (data.status === 'success' && data.connectionId) {
        finish(() => resolve({ connectionId: data.connectionId, username: data.username || '' }));
      } else {
        finish(() => reject(new Error(data.message || 'Instagram connection failed.')));
      }
    };
    window.addEventListener('message', onMessage);

    const closedTimer = window.setInterval(() => {
      if (popup.closed) {
        finish(() => reject(new Error('The Instagram window was closed before finishing.')));
      }
    }, 600);

    startInstagramBusinessLogin(params)
      .then((authorizeUrl) => {
        if (!settled) popup.location.href = authorizeUrl;
      })
      .catch((err) => {
        popup.close();
        finish(() => reject(err instanceof Error ? err : new Error('Could not start Instagram login.')));
      });
  });
}
