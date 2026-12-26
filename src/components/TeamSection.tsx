import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Loader2, LogOut, Mail, MessageCircle, Trash2, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { OwnerWorkspace } from '../types';
import {
  TeamInvite,
  TeamMember,
  buildInviteLink,
  cancelTeamInvite,
  createTeamInvite,
  leaveWorkspace,
  listTeamInvites,
  listTeamMembers,
  removeTeamMember,
} from '../lib/team';

interface TeamInviteBarProps {
  workspace: OwnerWorkspace;
  /** The saved business name. Without it nobody can be invited. */
  businessName: string;
  onInvited: () => void;
}

interface TeamSectionProps {
  workspace: OwnerWorkspace;
  /** Changes when a new invite is made, to load the list again. */
  refreshKey: number;
  onLeft: () => void;
}

type InviteLink = Pick<TeamInvite, 'invite_id' | 'email'>;

const smallButtonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50';

const copyInviteLink = async (invite: InviteLink) => {
  try {
    await navigator.clipboard.writeText(buildInviteLink(invite));
    toast.success('Invite link copied. Send it to your staff.');
  } catch {
    toast.error('Could not copy the link. Use the WhatsApp button instead.');
  }
};

const whatsAppShareUrl = (invite: InviteLink, teamName: string) =>
  `https://wa.me/?text=${encodeURIComponent(
    `You are invited to join ${teamName} on Zivofly. Open this link and use the email ${invite.email}: ${buildInviteLink(invite)}`
  )}`;

/** One line inside the profile form, so it is not a form of its own. */
export const TeamInviteBar: React.FC<TeamInviteBarProps> = ({ workspace, businessName, onInvited }) => {
  const [email, setEmail] = useState('');
  const [isInviting, setIsInviting] = useState(false);

  const handleInvite = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || isInviting) return;
    setIsInviting(true);
    try {
      const inviteId = await createTeamInvite(workspace.id, trimmed);
      setEmail('');
      toast.success('Invite created. Now send the link to your staff.', {
        duration: 10000,
        action: {
          label: 'Copy link',
          onClick: () => void copyInviteLink({ invite_id: inviteId, email: trimmed }),
        },
      });
      onInvited();
    } catch (err: any) {
      toast.error(err?.message || 'Could not create the invite');
    } finally {
      setIsInviting(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor="team-invite-email" className="text-xs font-bold text-foreground">
        Invite your team
      </label>
      <div className="relative">
        <Mail className="size-3.5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id="team-invite-email"
          type="text"
          inputMode="email"
          autoComplete="off"
          disabled={!businessName}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void handleInvite();
          }}
          placeholder="Staff email address"
          className="w-full rounded-xl border border-input bg-card pl-9 pr-24 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-2xs font-medium disabled:bg-muted/50 disabled:cursor-not-allowed"
        />
        <button
          type="button"
          disabled={isInviting || !businessName}
          onClick={() => void handleInvite()}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
        >
          {isInviting ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
          <span>Invite</span>
        </button>
      </div>
      {!businessName && (
        <p className="text-[11px] text-muted-foreground">
          Save your business name first, so people know who invited them.
        </p>
      )}
    </div>
  );
};

export const TeamSection: React.FC<TeamSectionProps> = ({ workspace, refreshKey, onLeft }) => {
  const isOwner = workspace.role !== 'member';
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [isLoading, setIsLoading] = useState(isOwner);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Removing or leaving needs a second click on "Yes"
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    try {
      const [memberRows, inviteRows] = await Promise.all([
        listTeamMembers(workspace.id),
        listTeamInvites(workspace.id),
      ]);
      setMembers((memberRows || []).filter((m) => m.member_role !== 'owner'));
      setInvites(inviteRows || []);
      setLoadError(null);
    } catch (err) {
      console.warn('[Zivofly] Could not load the team:', err);
      setLoadError('Your team could not be loaded. Please refresh the page.');
    } finally {
      setIsLoading(false);
    }
  }, [workspace.id]);

  useEffect(() => {
    if (isOwner) void loadTeam();
  }, [isOwner, loadTeam, refreshKey]);

  const runAction = async (id: string, action: () => Promise<unknown>, done: string) => {
    setBusyId(id);
    try {
      await action();
      toast.success(done);
      return true;
    } catch (err: any) {
      toast.error(err?.message || 'Something went wrong. Please try again.');
      return false;
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  const renderConfirm = (question: string, id: string, onYes: () => void) => (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">{question}</span>
      <button
        type="button"
        disabled={busyId !== null}
        onClick={onYes}
        className="inline-flex items-center gap-1.5 rounded-lg bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 transition-colors cursor-pointer disabled:opacity-50"
      >
        {busyId === id && <Loader2 className="size-3.5 animate-spin" />}
        <span>Yes</span>
      </button>
      <button
        type="button"
        disabled={busyId !== null}
        onClick={() => setConfirmId(null)}
        className={smallButtonClass}
      >
        No
      </button>
    </div>
  );

  if (!isOwner) {
    return (
      <div className="surface-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Users className="size-5 text-primary shrink-0" />
          <div>
            <h2 className="text-base font-bold text-foreground">You are staff in {workspace.name}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              You can read and answer customer chats. The owner manages channels, agents and billing.
            </p>
          </div>
        </div>
        {confirmId === 'leave' ? (
          renderConfirm('Leave this team?', 'leave', async () => {
            const left = await runAction('leave', () => leaveWorkspace(workspace.id), 'You left the team');
            if (left) onLeft();
          })
        ) : (
          <button type="button" onClick={() => setConfirmId('leave')} className={smallButtonClass}>
            <LogOut className="size-3.5" />
            <span>Leave team</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div id="team-section" className="surface-card p-6 space-y-4">
      <h3 className="text-sm font-bold text-foreground uppercase tracking-wider text-muted-foreground">
        Workspace Members
      </h3>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          <span>Loading team…</span>
        </div>
      ) : loadError ? (
        <p className="text-xs text-destructive">{loadError}</p>
      ) : members.length + invites.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No members yet. Invite staff to answer customer chats in your Inbox.
        </p>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border">
          {members.map((member) => (
            <div
              key={member.user_id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground truncate">
                  {member.full_name || member.email}
                </div>
                <div className="text-[11px] text-muted-foreground truncate">{member.email}</div>
              </div>
              {confirmId === member.user_id ? (
                renderConfirm('Remove this person?', member.user_id, async () => {
                  await runAction(
                    member.user_id,
                    () => removeTeamMember(workspace.id, member.user_id),
                    'Removed from your team'
                  );
                  await loadTeam();
                })
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmId(member.user_id)}
                  className={smallButtonClass}
                >
                  <Trash2 className="size-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          ))}

          {invites.map((invite) => (
            <div
              key={invite.invite_id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground truncate">{invite.email}</div>
                <div className="text-[11px] text-amber-600 dark:text-amber-400">
                  Waiting to join. Invite ends {new Date(invite.expires_at).toLocaleDateString()}.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={whatsAppShareUrl(invite, workspace.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={smallButtonClass}
                >
                  <MessageCircle className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Send on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => void copyInviteLink(invite)}
                  className={smallButtonClass}
                >
                  <Copy className="size-3.5" />
                  <span>Copy link</span>
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={async () => {
                    await runAction(
                      invite.invite_id,
                      () => cancelTeamInvite(invite.invite_id),
                      'Invite cancelled'
                    );
                    await loadTeam();
                  }}
                  className={smallButtonClass}
                >
                  <X className="size-3.5" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
