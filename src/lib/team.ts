import { supabase } from './supabaseClient';

export interface MyWorkspace {
  workspace_id: string;
  name: string;
  member_role: 'owner' | 'member';
  in_use: boolean;
}

export interface TeamMember {
  user_id: string;
  full_name: string | null;
  email: string;
  member_role: 'owner' | 'member';
}

export interface TeamInvite {
  invite_id: string;
  email: string;
  expires_at: string;
}

export interface MyInvite {
  invite_id: string;
  workspace_name: string;
  invited_by_name: string;
}

async function callTeamFunction<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || 'Something went wrong. Please try again.');
  return data as T;
}

export const listMyWorkspaces = () => callTeamFunction<MyWorkspace[]>('list_my_workspaces');

/** Gives the signed-in user a workspace of their own, next to any team they joined. */
export const createMyWorkspace = () => callTeamFunction<string>('create_my_workspace');

export const listMyInvites = () => callTeamFunction<MyInvite[]>('list_my_workspace_invites');

export const respondToInvite = (inviteId: string, accept: boolean) =>
  callTeamFunction<string>('respond_to_workspace_invite', {
    p_invite_id: inviteId,
    p_accept: accept,
  });

export const listTeamMembers = (workspaceId: string) =>
  callTeamFunction<TeamMember[]>('list_workspace_members', { p_workspace_id: workspaceId });

export const listTeamInvites = (workspaceId: string) =>
  callTeamFunction<TeamInvite[]>('list_workspace_invites', { p_workspace_id: workspaceId });

export const createTeamInvite = (workspaceId: string, email: string) =>
  callTeamFunction<string>('create_workspace_invite', {
    p_workspace_id: workspaceId,
    p_email: email,
  });

export const cancelTeamInvite = (inviteId: string) =>
  callTeamFunction<null>('cancel_workspace_invite', { p_invite_id: inviteId });

export const removeTeamMember = (workspaceId: string, userId: string) =>
  callTeamFunction<null>('remove_workspace_member', {
    p_workspace_id: workspaceId,
    p_user_id: userId,
  });

export const leaveWorkspace = (workspaceId: string) =>
  callTeamFunction<null>('leave_workspace', { p_workspace_id: workspaceId });

/** Name shown for a workspace whose owner has not entered a business name yet. */
export function displayWorkspaceName(workspace: Pick<MyWorkspace, 'name' | 'member_role'>): string {
  const name = (workspace.name || '').trim();
  if (name && name !== 'My Workspace' && name !== 'My Business') return name;
  return workspace.member_role === 'owner' ? 'My Workspace' : 'Team workspace';
}

/**
 * The link holds no secret: the invite opens only for a signed-in user with this confirmed email.
 */
export function buildInviteLink(invite: Pick<TeamInvite, 'invite_id' | 'email'>): string {
  const params = new URLSearchParams({ mode: 'signup', invite: invite.invite_id, email: invite.email });
  return `${window.location.origin}/auth?${params.toString()}`;
}

const PENDING_INVITE_KEY = 'zivofly_pending_team_invite';

/** Keeps the invite while the person goes to Google, or to their mailbox, and comes back. */
export function rememberInvite(invite: Pick<TeamInvite, 'invite_id' | 'email'>): void {
  try {
    localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(invite));
  } catch {
    // ignore storage failures: the person still sees the invite after signing in
  }
}

export type InviteOutcome =
  | { status: 'joined'; workspaceId: string; teamName: string }
  | { status: 'wrong_email'; invitedEmail: string }
  | { status: 'closed' };

/**
 * Joins the team when the person signed in from an invite link, whichever way they signed in.
 * Returns `null` when there is nothing to do.
 */
export async function acceptRememberedInvite(userEmail: string): Promise<InviteOutcome | null> {
  let pending: Pick<TeamInvite, 'invite_id' | 'email'> | null = null;
  try {
    pending = JSON.parse(localStorage.getItem(PENDING_INVITE_KEY) || 'null');
  } catch {
    // ignore unreadable value
  }
  if (!pending?.invite_id) return null;

  if ((pending.email || '').toLowerCase() !== userEmail.toLowerCase()) {
    localStorage.removeItem(PENDING_INVITE_KEY);
    return { status: 'wrong_email', invitedEmail: pending.email };
  }

  const invite = ((await listMyInvites()) || []).find((i) => i.invite_id === pending.invite_id);
  if (invite) {
    const workspaceId = await respondToInvite(invite.invite_id, true);
    localStorage.removeItem(PENDING_INVITE_KEY);
    return {
      status: 'joined',
      workspaceId,
      teamName: displayWorkspaceName({ name: invite.workspace_name, member_role: 'member' }),
    };
  }

  // Staff may use the same link again just to sign in
  const alreadyInTeam = ((await listMyWorkspaces()) || []).some((w) => w.member_role === 'member');
  localStorage.removeItem(PENDING_INVITE_KEY);
  return alreadyInTeam ? null : { status: 'closed' };
}
