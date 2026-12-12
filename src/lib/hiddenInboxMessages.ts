// Messages deleted from the Inbox view. Like "Remove from Inbox" for conversations,
// this hides the message for this workspace on this device; the stored record stays.
export const HIDDEN_INBOX_MESSAGES_STORAGE_PREFIX = 'zivofly_inbox_hidden_messages_v1_';

function storageKey(workspaceId?: string | null): string {
  const scope =
    typeof workspaceId === 'string' && workspaceId.trim() ? workspaceId.trim() : 'default';
  return `${HIDDEN_INBOX_MESSAGES_STORAGE_PREFIX}${scope}`;
}

export function getHiddenMessageIds(workspaceId?: string | null): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey(workspaceId));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function hideMessageInInbox(workspaceId: string | null | undefined, messageId: string): Set<string> {
  const next = getHiddenMessageIds(workspaceId);
  next.add(messageId);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(storageKey(workspaceId), JSON.stringify([...next]));
    } catch {
      // Storage full or blocked: the message stays hidden for this session only.
    }
  }
  return next;
}
