import React, { useEffect, useState } from 'react';
import { AlertTriangle, Building2, LogOut, RefreshCw, User as UserIcon } from 'lucide-react';
import { listMyWorkspaces } from '../lib/team';
import { CreateWorkspaceButton } from './CreateWorkspaceButton';

interface NoWorkspaceCardProps {
  error: string | null;
  onRetry: () => void;
  onCreated: (workspaceId: string) => void;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
}

/** Signed in, but no workspace is open: either the person has none yet, or it could not be loaded. */
export const NoWorkspaceCard: React.FC<NoWorkspaceCardProps> = ({
  error,
  onRetry,
  onCreated,
  onNavigate,
  onSignOut,
}) => {
  const [hasNone, setHasNone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listMyWorkspaces()
      .then((rows) => {
        if (!cancelled) setHasNone(Array.isArray(rows) && rows.length === 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const secondaryButtonClass =
    'w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer';

  return (
    <div className="mx-auto max-w-lg py-12">
      <div className="surface-card p-6 sm:p-8 text-center space-y-5">
        {hasNone ? (
          <div className="mx-auto size-12 rounded-2xl bg-accent flex items-center justify-center text-primary">
            <Building2 className="size-6" />
          </div>
        ) : (
          <div className="mx-auto size-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <AlertTriangle className="size-6" />
          </div>
        )}
        <div className="space-y-2">
          <h1 className="text-2xl font-medium tracking-tight text-foreground">
            {hasNone ? 'You have no workspace yet' : 'Workspace Recovery Needed'}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {hasNone
              ? 'If someone invited you, join their team above. If you have your own business, create your own workspace. You can do both.'
              : error ||
                'Your account is signed in, but we could not locate or provision an owner workspace for your account.'}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
          {hasNone ? (
            <CreateWorkspaceButton onCreated={onCreated} />
          ) : (
            <button
              type="button"
              onClick={onRetry}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer"
            >
              <RefreshCw className="size-3.5" />
              <span>Retry Workspace Setup</span>
            </button>
          )}
          {!hasNone && (
            <button type="button" onClick={() => onNavigate('/profile')} className={secondaryButtonClass}>
              <UserIcon className="size-3.5" />
              <span>Account Profile</span>
            </button>
          )}
          <button type="button" onClick={onSignOut} className={secondaryButtonClass}>
            <LogOut className="size-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
