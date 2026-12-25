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
export function buildInviteLink(email: string): string {
  const params = new URLSearchParams({ mode: 'signup', invite: '1', email });
  return `${window.location.origin}/auth?${params.toString()}`;
}
