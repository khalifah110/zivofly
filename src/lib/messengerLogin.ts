import { startMessengerPageLogin } from './supabaseService';

/**
 * Real Facebook Page login for Messenger (Meta app zivoflymg).
 *
 * Works like Instagram: a same-tab redirect, not a popup.
 * 1. `beginMessengerLogin` remembers the chosen agent and sends the tab to Facebook.
 * 2. The `messenger-oauth` edge function saves the Pages the user granted and redirects to
 *    /messenger-connected.
 * 3. `handleMessengerLoginReturn` (called from main.tsx) saves the result and returns
 *    the tab to /connect/messenger.
 * 4. The connect page reads it with `consumeMessengerLoginResult`.
 */

const RETURN_PATH = '/messenger-connected';
const PENDING_KEY = 'zivofly_messenger_login_pending';
const RESULT_KEY = 'zivofly_messenger_login_result';

export interface MessengerLoginReturn {
  status: 'success' | 'error';
  connectionId: string;
  pageName: string;
  pageCount: number;
  message: string;
  agentId: string;
}

export async function beginMessengerLogin(params: {
  workspaceId?: string | null;
  agentId?: string | null;
}): Promise<void> {
  const authorizeUrl = await startMessengerPageLogin(params);
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ agentId: params.agentId || '' }));
  } catch {
    // Storage unavailable: the agent can still be picked again after returning.
  }
  window.location.assign(authorizeUrl);
}

/** Runs before the app renders. Returns true when this page load is the Facebook return. */
export function handleMessengerLoginReturn(): boolean {
  if (typeof window === 'undefined' || window.location.pathname !== RETURN_PATH) return false;
  const params = new URLSearchParams(window.location.search);
  try {
    const agentId = JSON.parse(sessionStorage.getItem(PENDING_KEY) || '{}')?.agentId || '';
    sessionStorage.removeItem(PENDING_KEY);
    const result: MessengerLoginReturn = {
      status: params.get('status') === 'success' ? 'success' : 'error',
      connectionId: params.get('connection_id') || '',
      pageName: params.get('page_name') || '',
      pageCount: Number(params.get('pages') || '0') || 0,
      message: params.get('message') || '',
      agentId,
    };
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
  } catch {
    // Ignore storage errors; the connect page will simply show the sign-in button again.
  }
  window.location.replace('/connect/messenger');
  return true;
}

export function consumeMessengerLoginResult(): MessengerLoginReturn | null {
  try {
    const raw = sessionStorage.getItem(RESULT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(RESULT_KEY);
    return JSON.parse(raw) as MessengerLoginReturn;
  } catch {
    return null;
  }
}
