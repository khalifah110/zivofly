import React, { useEffect, useState } from 'react';
import { Loader2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { MyInvite, displayWorkspaceName, getInvitePreview, listMyInvites, respondToInvite } from '../lib/team';

interface TeamInviteBannerProps {
  userId: string;
  onJoined: (workspaceId: string) => void;
}

export const TeamInviteBanner: React.FC<TeamInviteBannerProps> = ({ userId, onJoined }) => {
  const [invites, setInvites] = useState<MyInvite[]>([]);
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listMyInvites()
      .then((rows) => {
        if (cancelled) return;
        setInvites(rows || []);
        for (const { invite_id: id } of rows || []) {
          getInvitePreview(id)
            .then((preview) => {
              const logoUrl = preview?.logoUrl;
              if (!cancelled && logoUrl) setPictures((prev) => ({ ...prev, [id]: logoUrl }));
            })
            .catch(() => {});
        }
      })
      .catch((err) => console.warn('[Zivofly] Could not load team invites:', err));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const handleRespond = async (invite: MyInvite, accept: boolean) => {
    setBusyId(invite.invite_id);
    try {
      const workspaceId = await respondToInvite(invite.invite_id, accept);
      setInvites((prev) => prev.filter((i) => i.invite_id !== invite.invite_id));
      if (accept) {
        toast.success('You joined the team');
        onJoined(workspaceId);
      } else {
        toast.success('Invite declined');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not answer this invite');
    } finally {
      setBusyId(null);
    }
  };

  if (invites.length === 0) return null;

  return (
    <div className="mb-6 space-y-3">
      {invites.map((invite) => {
        const teamName = displayWorkspaceName({ name: invite.workspace_name, member_role: 'member' });
        return (
          <div
            key={invite.invite_id}
            className="surface-card flex flex-wrap items-center justify-between gap-4 p-5"
          >
            <div className="flex items-center gap-3 min-w-0">
              {pictures[invite.invite_id] ? (
                <img
                  src={pictures[invite.invite_id]}
                  alt=""
                  className="size-10 rounded-xl object-cover border border-border shrink-0"
                />
              ) : (
                <div className="size-10 rounded-xl bg-accent flex items-center justify-center shrink-0">
                  <Users className="size-5 text-primary" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-medium text-foreground break-words">
                  {invite.invited_by_name || 'The owner'} invited you to join {teamName}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  You will be able to read and answer customer chats in their Inbox.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleRespond(invite, false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
              >
                Decline
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleRespond(invite, true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
              >
                {busyId === invite.invite_id && <Loader2 className="size-3.5 animate-spin" />}
                <span>Join team</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
