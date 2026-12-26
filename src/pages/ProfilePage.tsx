import React, { useEffect, useState } from 'react';
import {
  Mail,
  Trash2,
  Save,
  CheckCircle2,
  AlertTriangle,
  Bot,
  LayoutGrid,
  Coins,
  LogOut,
  Building2,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { User, Agent, ChannelConnection, OwnerWorkspace } from '../types';
import { apiFetch } from '../lib/api';
import { DeleteAccountModal } from '../components/DeleteAccountModal';
import { BusinessPicture } from '../components/BusinessPicture';
import { CreateWorkspaceButton } from '../components/CreateWorkspaceButton';
import { TeamInviteBar, TeamSection } from '../components/TeamSection';
import { MyWorkspace, displayWorkspaceName, listMyWorkspaces, savedBusinessName } from '../lib/team';
import { supabase } from '../lib/supabaseClient';

interface ProfilePageProps {
  user: User | null;
  agents: Agent[];
  connections: ChannelConnection[];
  activeWorkspace?: OwnerWorkspace | null;
  workspaceRecoveryError?: string | null;
  onRetryWorkspace?: () => void;
  onSwitchWorkspace: (workspaceId: string) => void;
  onLeftWorkspace: () => void;
  onPictureChanged: (logoUrl: string) => void;
  onUserUpdated: (updatedUser: User) => void;
  onAccountDeleted: () => void;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  agents,
  connections,
  activeWorkspace = null,
  workspaceRecoveryError = null,
  onRetryWorkspace,
  onSwitchWorkspace,
  onLeftWorkspace,
  onPictureChanged,
  onUserUpdated,
  onAccountDeleted,
  onNavigate,
  onSignOut,
}) => {
  const isStaff = activeWorkspace?.role === 'member';

  // Own workspace plus any team joined as staff
  const [workspaces, setWorkspaces] = useState<MyWorkspace[]>([]);
  useEffect(() => {
    if (!supabase || !activeWorkspace?.id) return;
    let cancelled = false;
    listMyWorkspaces()
      .then((rows) => {
        if (!cancelled) setWorkspaces(rows || []);
      })
      .catch((err) => console.warn('[Zivofly] Could not list workspaces:', err));
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.id]);

  // Form edit states
  const resolveCleanBusinessName = (u: User | null) => {
    if (!u?.businessName) return '';
    const trimmed = u.businessName.trim();
    if (trimmed === 'My Business' || trimmed === 'My Workspace') {
      return '';
    }
    return trimmed;
  };

  const [name, setName] = useState(user?.name || '');
  const [businessName, setBusinessName] = useState(() => resolveCleanBusinessName(user));
  const [isSaving, setIsSaving] = useState(false);
  const [teamRefreshKey, setTeamRefreshKey] = useState(0);

  // Deletion modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sync state if user prop changes
  React.useEffect(() => {
    if (user) {
      setName(user.name || '');
      setBusinessName(resolveCleanBusinessName(user));
    }
  }, [user]);

  const hasEnteredValidBusinessName = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return false;
    if (trimmed === 'My Business' || trimmed === 'My Workspace') return false;
    return true;
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error('Full name cannot be empty');
      return;
    }

    const savedName = (user?.name || '').trim();
    const trimmedBiz = businessName.trim();
    const savedBiz = resolveCleanBusinessName(user);
    const nameChanged = trimmedName !== savedName;
    const bizChanged = trimmedBiz !== savedBiz;
    const workspaceNeedsSync =
      !isStaff &&
      Boolean(activeWorkspace?.id) &&
      hasEnteredValidBusinessName(trimmedBiz) &&
      activeWorkspace?.name !== trimmedBiz;

    const payload: Record<string, string> = {};
    if (nameChanged) {
      payload.name = trimmedName;
    }
    if (bizChanged || workspaceNeedsSync) {
      payload.businessName = trimmedBiz;
      if (activeWorkspace?.id) {
        payload.workspaceId = activeWorkspace.id;
      }
    }

    if (!nameChanged && !bizChanged && !workspaceNeedsSync) {
      toast.info('No profile changes to save');
      return;
    }

    setIsSaving(true);
    try {
      const res = await apiFetch('/api/user/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        const updated = data.user || {
          ...user,
          ...(nameChanged ? { name: trimmedName } : {}),
          ...(bizChanged || workspaceNeedsSync ? { businessName: trimmedBiz } : {}),
        };
        onUserUpdated(updated);

        toast.success('Profile details saved successfully', {
          icon: <CheckCircle2 className="size-4 text-emerald-500" />,
        });
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData?.error || 'Failed to update profile');
      }
    } catch {
      toast.error('An error occurred while saving your profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      const res = await apiFetch('/api/user/account', {
        method: 'DELETE',
      });

      if (res.ok) {
        toast.success('Your account and all associated data have been permanently deleted.');
        setIsDeleteModalOpen(false);
        onAccountDeleted();
      } else {
        toast.error('Failed to delete account. Please try again.');
      }
    } catch (err) {
      console.error('Delete account error:', err);
      toast.error('Failed to delete account. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  // User initials for avatar
  const getInitials = (userName?: string, userEmail?: string) => {
    if (userName && userName.trim()) {
      const parts = userName.trim().split(' ');
      if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      return parts[0].slice(0, 2).toUpperCase();
    }
    if (userEmail) return userEmail.slice(0, 2).toUpperCase();
    return 'ZI';
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-display">
              Account Profile
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your personal profile, credentials, and account preferences.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shadow-2xs cursor-pointer"
          >
            <LogOut className="size-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Profile Info & Workspace Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Profile Card & Edit Form (7 cols) */}
        <div className="lg:col-span-7 surface-card p-6 sm:p-7 space-y-6">
          {/* Avatar and Identity */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-5 border-b border-border">
            <div className="relative">
              {supabase && activeWorkspace && !isStaff ? (
                <BusinessPicture
                  workspace={activeWorkspace}
                  personPhotoUrl={user?.avatarUrl}
                  initials={getInitials(user?.name, user?.email)}
                  onChanged={onPictureChanged}
                />
              ) : user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name || 'User avatar'}
                  className="size-16 rounded-2xl object-cover border border-border shadow-md"
                />
              ) : (
                <div className="size-16 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center text-xl font-bold font-mono shadow-md">
                  {getInitials(user?.name, user?.email)}
                </div>
              )}
              {(!supabase || !activeWorkspace || isStaff) && (
                <span className="absolute -bottom-1 -right-1 size-4 rounded-full bg-emerald-500 ring-2 ring-card" />
              )}
            </div>

            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">
                {user?.name || 'Zivofly User'}
              </h2>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Mail className="size-3.5 text-muted-foreground shrink-0" />
                <span>{user?.email || 'user@example.com'}</span>
              </div>
            </div>
          </div>

          {/* Edit Form */}
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="profile-name" className="text-xs font-bold text-foreground">
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Jane Doe"
                className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-2xs font-medium"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-email" className="text-xs font-bold text-foreground">
                Account Email
              </label>
              <div className="relative">
                <input
                  id="profile-email"
                  type="email"
                  value={user?.email || ''}
                  disabled
                  className="w-full rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground cursor-not-allowed shadow-2xs"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  Verified
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Your primary login email address.
              </p>
            </div>

            {!isStaff && (
            <div className="space-y-1.5">
              <label htmlFor="profile-business-name" className="text-xs font-bold text-foreground">
                Business Name
              </label>
              <div className="relative">
                <Building2 className="size-3.5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-business-name"
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g Zivofly"
                  className="w-full rounded-xl border border-input bg-card pl-9 pr-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-2xs font-medium"
                />
              </div>
            </div>
            )}

            {supabase && activeWorkspace && !isStaff && (
              <TeamInviteBar
                workspace={activeWorkspace}
                businessName={savedBusinessName(user?.businessName)}
                onInvited={() => setTeamRefreshKey((key) => key + 1)}
              />
            )}

            <div className="pt-3 border-t border-border flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-5 py-2.5 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="size-3.5" />
                <span>{isSaving ? 'Saving changes…' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Workspace Quick Overview & Actions (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Workspace Resources Summary Card */}
          <div className="surface-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground uppercase tracking-wider text-muted-foreground">
                Workspace Overview
              </h3>
            </div>

            {!activeWorkspace ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-foreground">
                      No Active Workspace Found
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {workspaceRecoveryError ||
                        'Your account is signed in, but no workspace could be loaded or provisioned yet. Retry workspace setup or contact support if this persists.'}
                    </p>
                  </div>
                </div>
                {onRetryWorkspace && (
                  <button
                    type="button"
                    onClick={onRetryWorkspace}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    <RefreshCw className="size-3.5" />
                    <span>Retry Workspace Setup</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {activeWorkspace.logoUrl ? (
                    <img src={activeWorkspace.logoUrl} alt="" className="size-6 rounded-md object-cover shrink-0" />
                  ) : (
                    <Building2 className="size-3.5 text-muted-foreground shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-foreground truncate">
                    {activeWorkspace.name || 'My Workspace'}
                  </span>
                </div>
              </div>
            )}

            {activeWorkspace && workspaces.length > 1 && (
              <div className="space-y-1.5">
                <label htmlFor="workspace-switcher" className="text-xs font-bold text-foreground">
                  Switch workspace
                </label>
                <select
                  id="workspace-switcher"
                  value={activeWorkspace.id}
                  onChange={(e) => onSwitchWorkspace(e.target.value)}
                  className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-2xs font-medium cursor-pointer"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.workspace_id} value={ws.workspace_id}>
                      {displayWorkspaceName(ws)} ({ws.member_role === 'owner' ? 'owner' : 'staff'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isStaff && workspaces.length > 0 && !workspaces.some((w) => w.member_role === 'owner') && (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Do you have your own business too? You can own a workspace and stay in this team.
                </p>
                <CreateWorkspaceButton onCreated={onSwitchWorkspace} />
              </div>
            )}

            {!isStaff && (
            <>
            <div className="grid grid-cols-2 gap-3">
              <div
                onClick={() => onNavigate('/agents')}
                className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-1 hover:bg-muted/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-medium">AI Agents</span>
                  <Bot className="size-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="text-2xl font-bold font-mono text-foreground">
                  {agents.length}
                </div>
                <span className="text-[10px] text-muted-foreground">Active Assistants</span>
              </div>

              <div
                onClick={() => onNavigate('/dashboard')}
                className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-1 hover:bg-muted/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-medium">Channels</span>
                  <LayoutGrid className="size-4 text-primary" />
                </div>
                <div className="text-2xl font-bold font-mono text-foreground">
                  {connections.filter((c) => c.status === 'connected').length}
                </div>
                <span className="text-[10px] text-muted-foreground">Connected Lines</span>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-muted/20 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/20">
                  <Coins className="size-4.5" />
                </div>
                <div>
                  <span className="text-xs font-bold text-foreground block">
                    Available Token
                  </span>
                  <span className="text-xs font-mono font-semibold text-muted-foreground">
                    {(Number(localStorage.getItem('zivofly_token_balance')) || 0).toLocaleString()} Tokens
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('/billing')}
                className="rounded-lg bg-card border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors shadow-2xs cursor-pointer shrink-0"
              >
                Billing
              </button>
            </div>
            </>
            )}
          </div>

          {supabase && activeWorkspace && (
            <TeamSection
              workspace={activeWorkspace}
              refreshKey={teamRefreshKey}
              onLeft={onLeftWorkspace}
            />
          )}
        </div>
      </div>

      {/* ============================================================ */}
      {/* DANGER ZONE: ACCOUNT DELETION                                */}
      {/* ============================================================ */}
      <div className="surface-card rounded-2xl border-2 border-destructive/40 bg-destructive/5 dark:bg-destructive/10 p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-destructive font-bold text-sm">
              <AlertTriangle className="size-4.5 text-destructive shrink-0" />
              <span>Danger Zone</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              Permanently Delete Your Account
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Permanently delete your personal profile, all active AI agents, connected WhatsApp and telephony phone lines, customer conversation history, and remaining token balances. This action is irreversible.
            </p>
          </div>

          <button
            id="open-delete-account-modal-btn"
            type="button"
            onClick={() => setIsDeleteModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-destructive hover:bg-destructive/90 active:scale-[0.98] text-destructive-foreground px-5 py-2.5 text-xs font-semibold shadow-xs transition-all cursor-pointer shrink-0"
          >
            <Trash2 className="size-4" />
            <span>Delete Account</span>
          </button>
        </div>

        <div className="rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-xs text-destructive space-y-1">
          <span className="font-bold">Please note before proceeding:</span>
          <p className="text-muted-foreground text-[11px] leading-relaxed">
            All trained prompt knowledge, custom cloned voices, document vectors, and external Google Sheets / CRM webhook integrations mapped to this account will be permanently unlinked and erased from Zivofly systems.
          </p>
        </div>
      </div>

      {/* Delete Account Confirmation Modal */}
      <DeleteAccountModal
        isOpen={isDeleteModalOpen}
        user={user}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDeleteAccount}
        onClose={() => setIsDeleteModalOpen(false)}
      />
    </div>
  );
};
