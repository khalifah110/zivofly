import { startInstagramBusinessLogin } from './supabaseService';

/**
 * Real Instagram Business Login (Instagram API with Instagram Login).
 *
 * Uses a same-tab redirect (not a popup): instagram.com cuts the link between a
 * popup and the page that opened it, so a popup cannot report back reliably.
 *
 * 1. `beginInstagramLogin` remembers the chosen agent and sends the tab to Instagram.
 * 2. The `instagram-oauth` edge function finishes the login and redirects to
 *    /instagram-connected.
 * 3. `handleInstagramLoginReturn` (called from main.tsx) saves the result and returns
 *    the tab to /connect/instagram.
 * 4. The connect page reads it with `consumeInstagramLoginResult`.
 */

const RETURN_PATH = '/instagram-connected';
const PENDING_KEY = 'zivofly_instagram_login_pending';
const RESULT_KEY = 'zivofly_instagram_login_result';

export interface InstagramLoginReturn {
  status: 'success' | 'error';
  connectionId: string;
  username: string;
  message: string;
  agentId: string;
}

export async function beginInstagramLogin(params: {
  workspaceId?: string | null;
  agentId?: string | null;
}): Promise<void> {
  const authorizeUrl = await startInstagramBusinessLogin(params);
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ agentId: params.agentId || '' }));
  } catch {
    // Storage unavailable: the agent can still be picked again after returning.
  }
  window.location.assign(authorizeUrl);
}

/** Runs before the app renders. Returns true when this page load is the Instagram return. */
export function handleInstagramLoginReturn(): boolean {
  if (typeof window === 'undefined' || window.location.pathname !== RETURN_PATH) return false;
  const params = new URLSearchParams(window.location.search);
  let agentId = '';
  try {
    agentId = JSON.parse(sessionStorage.getItem(PENDING_KEY) || '{}')?.agentId || '';
    sessionStorage.removeItem(PENDING_KEY);
    const result: InstagramLoginReturn = {
      status: params.get('status') === 'success' ? 'success' : 'error',
      connectionId: params.get('connection_id') || '',
      username: params.get('username') || '',
      message: params.get('message') || '',
      agentId,
    };
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
  } catch {
    // Ignore storage errors; the connect page will simply show the sign-in button again.
  }
  window.location.replace('/connect/instagram');
  return true;
}

export function consumeInstagramLoginResult(): InstagramLoginReturn | null {
  try {
    const raw = sessionStorage.getItem(RESULT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(RESULT_KEY);
    return JSON.parse(raw) as InstagramLoginReturn;
  } catch {
    return null;
  }
}
