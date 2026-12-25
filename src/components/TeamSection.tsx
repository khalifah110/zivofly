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

interface TeamSectionProps {
  workspace: OwnerWorkspace;
  onLeft: () => void;
}

const smallButtonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50';

export const TeamSection: React.FC<TeamSectionProps> = ({ workspace, onLeft }) => {
  const isOwner = workspace.role !== 'member';
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(isOwner);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isInviting, setIsInviting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Removing or leaving needs a second click on "Yes"
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    try {
      const [memberRows, inviteRows] = await Promise.all([
        listTeamMembers(workspace.id),
        listTeamInvites(workspace.id),
      ]);
      setMembers(memberRows || []);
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
  }, [isOwner, loadTeam]);

  const copyInviteLink = async (inviteEmail: string) => {
    try {
      await navigator.clipboard.writeText(buildInviteLink(inviteEmail));
      toast.success('Invite link copied. Send it to your staff.');
    } catch {
      toast.error('Could not copy the link. Use the WhatsApp button instead.');
    }
  };

  const whatsAppShareUrl = (inviteEmail: string) =>
    `https://wa.me/?text=${encodeURIComponent(
      `You are invited to join ${workspace.name} on Zivofly. Open this link and use the email ${inviteEmail}: ${buildInviteLink(inviteEmail)}`
    )}`;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;
    setIsInviting(true);
    try {
      await createTeamInvite(workspace.id, trimmed);
      setEmail('');
      toast.success('Invite created. Now send the link to your staff.');
      await loadTeam();
    } catch (err: any) {
      toast.error(err?.message || 'Could not create the invite');
    } finally {
      setIsInviting(false);
    }
  };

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
      <div className="surface-card p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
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
    <div id="team-section" className="surface-card p-6 sm:p-7 space-y-5">
      <div>
        <h2 className="text-xl font-bold text-foreground">Team</h2>
        <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
          Invite staff to answer customer chats in your Inbox. Staff cannot see billing or change your
          agents and channels.
        </p>
      </div>

      <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Mail className="size-3.5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="team-invite-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Staff email address"
            aria-label="Staff email address"
            className="w-full rounded-xl border border-input bg-card pl-9 pr-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-2xs font-medium"
          />
        </div>
        <button
          type="submit"
          disabled={isInviting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-5 py-2.5 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
        >
          {isInviting ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
          <span>Invite</span>
        </button>
      </form>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          <span>Loading team…</span>
        </div>
      ) : loadError ? (
        <p className="text-xs text-destructive">{loadError}</p>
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
              {member.member_role === 'owner' ? (
                <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  Owner
                </span>
              ) : confirmId === member.user_id ? (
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
                  href={whatsAppShareUrl(invite.email)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={smallButtonClass}
                >
                  <MessageCircle className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Send on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => void copyInviteLink(invite.email)}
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
