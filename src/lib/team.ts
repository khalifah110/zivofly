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

const PICTURE_BUCKET = 'business-pictures';
const PICTURE_SIZE = 256;

export function businessPictureUrl(path?: string | null): string | undefined {
  if (!supabase || !path) return undefined;
  return supabase.storage.from(PICTURE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Who sent the invite. Works before signing in. */
export async function getInvitePreview(
  inviteId: string
): Promise<{ name: string; logoUrl?: string } | null> {
  const rows = await callTeamFunction<{ workspace_name: string; logo_path: string | null }[]>(
    'get_workspace_invite_preview',
    { p_invite_id: inviteId }
  );
  const row = rows?.[0];
  return row ? { name: row.workspace_name, logoUrl: businessPictureUrl(row.logo_path) } : null;
}

/** Crops to a small square, so any phone photo uploads fast. */
async function toSquarePicture(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This file is not a picture we can read. Use a JPG or PNG.');
  });
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PICTURE_SIZE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE);
  context.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    0,
    0,
    PICTURE_SIZE,
    PICTURE_SIZE
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare the picture.'))),
      'image/jpeg',
      0.9
    )
  );
}

/** Deletes the workspace's stored pictures, except the one in use. */
export async function removeStoredPictures(workspaceId: string, keepPath?: string): Promise<void> {
  if (!supabase) return;
  const bucket = supabase.storage.from(PICTURE_BUCKET);
  const { data: files } = await bucket.list(workspaceId);
  const old = (files || []).map((f) => `${workspaceId}/${f.name}`).filter((p) => p !== keepPath);
  if (old.length > 0) await bucket.remove(old);
}

export async function uploadBusinessPicture(workspaceId: string, file: File): Promise<string> {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const picture = await toSquarePicture(file);
  // A new name each time, so browsers never show the old picture
  const path = `${workspaceId}/${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from(PICTURE_BUCKET)
    .upload(path, picture, { contentType: 'image/jpeg' });
  if (uploadError) throw new Error(uploadError.message);

  const { data, error } = await supabase
    .from('workspaces')
    .update({ logo_path: path })
    .eq('id', workspaceId)
    .select('id')
    .maybeSingle();
  if (error || !data) throw new Error(error?.message || 'Could not save the picture.');

  void removeStoredPictures(workspaceId, path).catch(() => {});
  return businessPictureUrl(path)!;
}

export const cancelTeamInvite = (inviteId: string) =>
  callTeamFunction<null>('cancel_workspace_invite', { p_invite_id: inviteId });

export const removeTeamMember = (workspaceId: string, userId: string) =>
  callTeamFunction<null>('remove_workspace_member', {
    p_workspace_id: workspaceId,
    p_user_id: userId,
  });

export const leaveWorkspace = (workspaceId: string) =>
  callTeamFunction<null>('leave_workspace', { p_workspace_id: workspaceId });

/** The name an owner saved, or '' when it is still empty or a placeholder. */
export function savedBusinessName(name?: string | null): string {
  const trimmed = (name || '').trim();
  return trimmed === 'My Business' || trimmed === 'My Workspace' ? '' : trimmed;
}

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
