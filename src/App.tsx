import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Toaster, toast } from 'sonner';
import { AlertTriangle, Loader2, RefreshCw, LogOut, User as UserIcon } from 'lucide-react';
import { Header } from './components/Header';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ConnectChannelPage } from './pages/ConnectChannelPage';
import { ChannelSettingsPage } from './pages/ChannelSettingsPage';
import { AgentsPage } from './pages/AgentsPage';
import { AgentDetailPage } from './pages/AgentDetailPage';
import { InboxPage } from './pages/InboxPage';
import { BillingPage } from './pages/BillingPage';
import { ProfilePage } from './pages/ProfilePage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsOfServicePage } from './pages/TermsOfServicePage';
import { SupportPage } from './pages/SupportPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import {
  Agent,
  ChannelConnection,
  Conversation,
  User,
  OwnerWorkspace,
} from './types';
import { apiFetch } from './lib/api';
import { supabase } from './lib/supabaseClient';
import {
  GOOGLE_OAUTH_RETURN_STORAGE_KEY,
  clearActiveWorkspaceCache,
  getOwnerWorkspace,
  processGoogleWorkspaceOAuthCallbackFromUrl,
  saveWorkspaceNameHint,
  setActiveWorkspaceId,
} from './lib/supabaseService';
import { TeamInviteBanner } from './components/TeamInviteBanner';
import { filterVisibleInboxConversations } from './lib/hiddenInboxConversations';
import { ThemeProvider, useTheme } from './context/ThemeContext';

function normalizePathname(rawPath: string): string {
  const base = (rawPath || '/').split('?')[0].split('#')[0].trim();
  return base || '/';
}

function isWorkspaceProtectedRoute(path: string): boolean {
  return (
    path === '/dashboard' ||
    path === '/inbox' ||
    path === '/profile' ||
    path.startsWith('/connect/') ||
    path.startsWith('/channels/') ||
    path === '/agents' ||
    path.startsWith('/agents/') ||
    path === '/billing' ||
    path === '/billing-tokens'
  );
}

function isPublicRoute(path: string): boolean {
  return (
    path === '/' ||
    path === '/auth' ||
    path === '/reset-password' ||
    path === '/privacy' ||
    path === '/privacy-policy' ||
    path === '/terms' ||
    path === '/terms-of-service' ||
    path === '/support' ||
    path === '/contact'
  );
}

/** Staff only answer chats. The database enforces this too; here we just hide the owner's pages. */
function isStaffRoute(path: string): boolean {
  return path === '/inbox' || path === '/profile' || isPublicRoute(path);
}

function AppContent() {
  const { theme } = useTheme();
  const [currentPath, setCurrentPath] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('google_oauth')) {
      try {
        const saved = sessionStorage.getItem(GOOGLE_OAUTH_RETURN_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (
            parsed?.path &&
            typeof parsed.path === 'string' &&
            parsed.path.startsWith('/agents/')
          ) {
            const search = window.location.search || '';
            const cleanTarget = normalizePathname(parsed.path);
            window.history.replaceState({}, '', `${cleanTarget}${search}`);
            return cleanTarget;
          }
        }
      } catch {
        // ignore
      }
    }
    return normalizePathname(window.location.pathname || '/');
  });
  const [user, setUser] = useState<User | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<OwnerWorkspace | null>(null);
  const [workspaceRecoveryError, setWorkspaceRecoveryError] = useState<string | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [connections, setConnections] = useState<ChannelConnection[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const lastWorkspaceIdRef = useRef<string | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const isLoadingDataRef = useRef<boolean>(false);
  const isRefreshingConversationsRef = useRef<boolean>(false);
  const pendingConversationsRefreshRef = useRef<boolean>(false);

  // Sync with browser navigation
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(normalizePathname(window.location.pathname || '/'));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(normalizePathname(path));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Initial data loading
  const loadData = async (options?: { showLoading?: boolean }) => {
    const shouldShowLoading = options?.showLoading ?? true;
    if (shouldShowLoading) {
      setIsLoading(true);
    }
    isLoadingDataRef.current = true;
    try {
      let sessionFallbackUser: User | null = null;
      let resolvedWorkspace: OwnerWorkspace | null = null;

      // First verify Supabase session directly
      if (supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData?.session?.user) {
          loadedUserIdRef.current = null;
          setUser(null);
          setActiveWorkspace(null);
          setWorkspaceRecoveryError(null);
          setAgents([]);
          setConnections([]);
          setConversations([]);
          lastWorkspaceIdRef.current = null;
          clearActiveWorkspaceCache();
          localStorage.removeItem('zivofly_agents');
          localStorage.removeItem('zivofly_connections');
          localStorage.removeItem('zivofly_conversations');
          setIsLoading(false);
          return;
        }

        const authUser = sessionData.session.user;
        loadedUserIdRef.current = authUser.id;
        sessionFallbackUser = {
          id: authUser.id,
          email: authUser.email || '',
          name:
            authUser.user_metadata?.full_name ||
            authUser.user_metadata?.name ||
            authUser.email?.split('@')[0] ||
            'User',
          businessName: '',
          avatarUrl:
            authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture,
        };

        try {
          resolvedWorkspace = await getOwnerWorkspace(authUser.id);
        } catch (wsErr: any) {
          resolvedWorkspace = null;
          setWorkspaceRecoveryError(
            wsErr?.message ||
              'Unable to load or provision your workspace right now.'
          );
        }

        if (resolvedWorkspace) {
          if (
            lastWorkspaceIdRef.current &&
            lastWorkspaceIdRef.current !== resolvedWorkspace.id
          ) {
            localStorage.removeItem('zivofly_agents');
            localStorage.removeItem('zivofly_connections');
            localStorage.removeItem('zivofly_conversations');
            localStorage.removeItem('zivofly_inbox_conv_status_overrides_v1');
          }
          lastWorkspaceIdRef.current = resolvedWorkspace.id;

          setActiveWorkspaceId(
            authUser.id,
            resolvedWorkspace.id,
            resolvedWorkspace.name
          );
          setActiveWorkspace(resolvedWorkspace);
          setWorkspaceRecoveryError(null);
        } else {
          lastWorkspaceIdRef.current = null;
          setActiveWorkspace(null);
          clearActiveWorkspaceCache(authUser.id);
          setWorkspaceRecoveryError((prev) =>
            prev ||
            'Your account is signed in, but no owner workspace is currently linked to it. Retry workspace setup or contact support if the issue persists.'
          );
        }
      }

      const [userRes, agentsRes, connRes, convsRes] = await Promise.all([
        apiFetch('/api/user/profile'),
        apiFetch('/api/agents'),
        apiFetch('/api/connections'),
        apiFetch('/api/conversations'),
      ]);

      if (userRes.ok) {
        const ct = userRes.headers.get('content-type');
        if (ct?.includes('application/json')) {
          const uData = await userRes.json();
          if (uData.user) setUser(uData.user);
          else setUser(sessionFallbackUser);
        } else if (sessionFallbackUser) {
          setUser(sessionFallbackUser);
        }
      } else if (sessionFallbackUser) {
        setUser(sessionFallbackUser);
      }

      if (agentsRes.ok) {
        const ct = agentsRes.headers.get('content-type');
        if (ct?.includes('application/json')) {
          const aData = await agentsRes.json();
          setAgents(Array.isArray(aData.agents) ? aData.agents : []);
        }
      } else {
        setAgents([]);
      }

      if (connRes.ok) {
        const ct = connRes.headers.get('content-type');
        if (ct?.includes('application/json')) {
          const cData = await connRes.json();
          const list = Array.isArray(cData.data)
            ? cData.data
            : Array.isArray(cData.connections)
            ? cData.connections
            : [];
          setConnections(list);
        }
      } else {
        setConnections([]);
      }

      if (convsRes.ok) {
        const ct = convsRes.headers.get('content-type');
        if (ct?.includes('application/json')) {
          const cvData = await convsRes.json();
          const loadedConversations: Conversation[] = Array.isArray(cvData.conversations)
            ? cvData.conversations
            : [];
          setConversations(
            filterVisibleInboxConversations(loadedConversations, resolvedWorkspace?.id)
          );
        }
      } else {
        setConversations([]);
      }
    } catch (err) {
      console.error('Failed to load initial data', err);
      loadedUserIdRef.current = null;
      setUser(null);
      setActiveWorkspace(null);
    } finally {
      isLoadingDataRef.current = false;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData({ showLoading: true });

    if (supabase) {
      const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          loadedUserIdRef.current = null;
          setUser(null);
          setActiveWorkspace(null);
          setWorkspaceRecoveryError(null);
          setAgents([]);
          setConnections([]);
          setConversations([]);
          lastWorkspaceIdRef.current = null;
          clearActiveWorkspaceCache();
          localStorage.removeItem('zivofly_agents');
          localStorage.removeItem('zivofly_connections');
          localStorage.removeItem('zivofly_conversations');
          setIsLoading(false);
          return;
        }

        // Ignore initial hydration (already handled on mount) and silent token/profile refreshes
        // so returning to the browser tab never triggers a loading screen or resets active pages.
        if (
          event === 'INITIAL_SESSION' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED' ||
          event === 'PASSWORD_RECOVERY'
        ) {
          if (session?.user?.id) {
            loadedUserIdRef.current = session.user.id;
          }
          return;
        }

        if (event === 'SIGNED_IN' && session?.user) {
          // Supabase JS v2 re-emits SIGNED_IN when a browser tab regains focus/visibility.
          // If this exact user is already loaded (or initial load is already in progress),
          // skip reloading so active tabs and unsaved form work are preserved.
          if (
            loadedUserIdRef.current === session.user.id ||
            isLoadingDataRef.current
          ) {
            loadedUserIdRef.current = session.user.id;
            return;
          }

          loadedUserIdRef.current = session.user.id;
          localStorage.removeItem('zivofly_agents');
          localStorage.removeItem('zivofly_connections');
          localStorage.removeItem('zivofly_conversations');
          void loadData({ showLoading: true });
        }
      });

      return () => {
        authListener?.subscription?.unsubscribe();
      };
    }
  }, []);

  // Ensure Google OAuth callback query parameters are handled even if the Edge Function redirects to '/' or '/dashboard'
  useEffect(() => {
    if (isLoading) return;
    const search = window.location.search || '';
    if (!search) return;

    const params = new URLSearchParams(search);
    if (!params.has('google_oauth')) return;

    if (!currentPath.startsWith('/agents/')) {
      if (user && agents.length > 0) {
        const targetPath = `/agents/${agents[0].id}`;
        window.history.replaceState({}, '', `${targetPath}${search}`);
        setCurrentPath(targetPath);
        return;
      }

      void processGoogleWorkspaceOAuthCallbackFromUrl().then((res) => {
        if (!res.handled) return;
        if (res.outcome === 'success') {
          toast.success(
            res.message ||
              `Connected ${res.serviceLabel || 'Google Workspace'} successfully!`
          );
        } else if (res.outcome === 'error') {
          toast.error(
            res.message ||
              'Google Workspace authorization could not be completed.'
          );
        }
      });
    }
  }, [isLoading, currentPath, user, agents]);

  const isStaff = activeWorkspace?.role === 'member';

  // Staff always land in the Inbox, even from an old link to an owner page
  useEffect(() => {
    if (!user || !isStaff || isStaffRoute(currentPath)) return;
    window.history.replaceState({}, '', '/inbox');
    setCurrentPath('/inbox');
  }, [user, isStaff, currentPath]);

  // An invite link opened by someone already signed in with that email goes straight to the app
  useEffect(() => {
    if (!user || currentPath !== '/auth') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('invite') !== '1') return;
    if ((params.get('email') || '').toLowerCase() !== (user.email || '').toLowerCase()) return;
    window.history.replaceState({}, '', '/dashboard');
    setCurrentPath('/dashboard');
  }, [user, currentPath]);

  const handleSwitchWorkspace = (workspaceId: string) => {
    if (!user || workspaceId === activeWorkspace?.id) return;
    setActiveWorkspaceId(user.id, workspaceId);
    setActiveWorkspace(null);
    navigate('/dashboard');
    void loadData({ showLoading: true });
  };

  const handleLeftWorkspace = () => {
    if (!user) return;
    clearActiveWorkspaceCache(user.id);
    setActiveWorkspace(null);
    navigate('/dashboard');
    void loadData({ showLoading: true });
  };

  // Handlers for state updates
  const handleSignOut = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    localStorage.removeItem('zivofly_token');
    localStorage.removeItem('zivofly_supabase_auth_token');
    loadedUserIdRef.current = null;
    lastWorkspaceIdRef.current = null;
    clearActiveWorkspaceCache(user?.id);
    setUser(null);
    setActiveWorkspace(null);
    setWorkspaceRecoveryError(null);
    setAgents([]);
    setConnections([]);
    setConversations([]);
    toast.success('Signed out');
    navigate('/');
  };

  const handleAccountDeleted = () => {
    localStorage.removeItem('zivofly_token');
    localStorage.removeItem('zivofly_user');
    localStorage.removeItem('zivofly_agents');
    localStorage.removeItem('zivofly_connections');
    localStorage.removeItem('zivofly_conversations');
    loadedUserIdRef.current = null;
    lastWorkspaceIdRef.current = null;
    clearActiveWorkspaceCache(user?.id);
    setUser(null);
    setActiveWorkspace(null);
    setWorkspaceRecoveryError(null);
    setAgents([]);
    setConnections([]);
    setConversations([]);
    navigate('/');
  };

  const handleConnectionCreated = (newConn: ChannelConnection) => {
    setConnections((prev) => [newConn, ...prev.filter((c) => c.id !== newConn.id)]);
  };

  const refreshConnections = async () => {
    try {
      const connRes = await apiFetch('/api/connections');
      if (connRes.ok) {
        const ct = connRes.headers.get('content-type');
        if (ct?.includes('application/json')) {
          const cData = await connRes.json();
          const list = Array.isArray(cData.data)
            ? cData.data
            : Array.isArray(cData.connections)
            ? cData.connections
            : [];
          setConnections(list);
        }
      }
    } catch (err) {
      console.warn('Failed to refresh channel connections', err);
    }
  };

  const refreshConversations = useCallback(
    async (targetWorkspaceId?: string | null) => {
      const effectiveWorkspaceId =
        targetWorkspaceId !== undefined
          ? targetWorkspaceId
          : activeWorkspace?.id || lastWorkspaceIdRef.current;

      if (isRefreshingConversationsRef.current) {
        pendingConversationsRefreshRef.current = true;
        return;
      }

      isRefreshingConversationsRef.current = true;
      try {
        const convsRes = await apiFetch('/api/conversations');
        if (convsRes.ok) {
          const ct = convsRes.headers.get('content-type');
          if (ct?.includes('application/json')) {
            const cvData = await convsRes.json();
            // Ignore a late answer for a workspace the user has already switched away from
            if (lastWorkspaceIdRef.current !== effectiveWorkspaceId) return;
            const loadedConversations: Conversation[] = Array.isArray(
              cvData.conversations
            )
              ? cvData.conversations
              : [];
            setConversations(
              filterVisibleInboxConversations(
                loadedConversations,
                effectiveWorkspaceId
              )
            );
          }
        }
      } catch (err) {
        console.warn('Failed to refresh conversations', err);
      } finally {
        isRefreshingConversationsRef.current = false;
        if (pendingConversationsRefreshRef.current) {
          pendingConversationsRefreshRef.current = false;
          void refreshConversations(effectiveWorkspaceId);
        }
      }
    },
    [activeWorkspace?.id]
  );

  // Realtime sync for new conversations and incoming/AI messages in the active workspace
  useEffect(() => {
    if (!supabase || !user?.id || !activeWorkspace?.id) return;

    const workspaceId = activeWorkspace.id;
    let debounceTimer: number | null = null;

    const scheduleConversationRefresh = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refreshConversations(workspaceId);
      }, 250);
    };

    const channel = supabase
      .channel(`zivofly-inbox-sync-${workspaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversations',
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => {
          scheduleConversationRefresh();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => {
          scheduleConversationRefresh();
        }
      )
      .subscribe();

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      void supabase.removeChannel(channel);
    };
  }, [user?.id, activeWorkspace?.id, refreshConversations]);

  // Refresh Inbox conversations on route entry, tab focus, and lightweight polling fallback
  useEffect(() => {
    if (!user?.id || !activeWorkspace?.id) return;
    if (currentPath !== '/inbox') return;

    const workspaceId = activeWorkspace.id;
    void refreshConversations(workspaceId);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshConversations(workspaceId);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshConversations(workspaceId);
      }
    }, 4000);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(pollInterval);
    };
  }, [currentPath, user?.id, activeWorkspace?.id, refreshConversations]);

  const handleConnectionUpdated = (updated: ChannelConnection) => {
    setConnections((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c))
    );
  };

  const handleAgentCreated = (newAgent: Agent) => {
    setAgents((prev) => [newAgent, ...prev.filter((a) => a.id !== newAgent.id)]);
  };

  const handleAgentUpdated = (updated: Agent) => {
    setAgents((prev) =>
      prev.map((a) => (a.id === updated.id ? updated : a))
    );
  };

  const handleAgentDeleted = (deletedId: string) => {
    setAgents((prev) => prev.filter((a) => a.id !== deletedId));
    setConnections((prev) =>
      prev.map((c) =>
        c.agent_id === deletedId
          ? { ...c, agent_id: null, agents: undefined }
          : c
      )
    );
  };

  const handleUpdateConversation = (updated: Conversation) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c))
    );
  };

  const handleHideConversation = (hiddenConversationId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== hiddenConversationId));
  };

  // Route matching
  const renderCurrentView = () => {
    if (currentPath === '/reset-password') {
      return (
        <ResetPasswordPage
          onNavigate={navigate}
          onSessionCleared={() => {
            loadedUserIdRef.current = null;
            clearActiveWorkspaceCache(user?.id);
            setUser(null);
            setActiveWorkspace(null);
            setWorkspaceRecoveryError(null);
            setAgents([]);
            setConnections([]);
            setConversations([]);
          }}
        />
      );
    }

    if (currentPath === '/auth') {
      return (
        <AuthPage
          onSignInSuccess={(u) => {
            setUser(u);
            if (!isLoadingDataRef.current || loadedUserIdRef.current !== u?.id) {
              if (u?.id) {
                loadedUserIdRef.current = u.id;
              }
              void loadData({ showLoading: true });
            }
          }}
          onNavigate={navigate}
        />
      );
    }

    if (currentPath === '/privacy' || currentPath === '/privacy-policy') {
      return (
        <PrivacyPolicyPage
          onNavigate={navigate}
          isAuthenticated={Boolean(user)}
        />
      );
    }

    if (currentPath === '/terms' || currentPath === '/terms-of-service') {
      return (
        <TermsOfServicePage
          onNavigate={navigate}
          isAuthenticated={Boolean(user)}
        />
      );
    }

    if (currentPath === '/support' || currentPath === '/contact') {
      return <SupportPage onNavigate={navigate} user={user} />;
    }

    if (currentPath === '/' && !user) {
      return <LandingPage onNavigate={navigate} isAuthenticated={false} />;
    }

    if (currentPath === '/' && user) {
      return <LandingPage onNavigate={navigate} isAuthenticated={true} />;
    }

    if (isLoading && isWorkspaceProtectedRoute(currentPath)) {
      return (
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="size-6 animate-spin text-primary" />
          <p className="text-sm">Loading workspace…</p>
        </div>
      );
    }

    if (
      supabase &&
      user &&
      !activeWorkspace &&
      isWorkspaceProtectedRoute(currentPath) &&
      currentPath !== '/profile'
    ) {
      return (
        <div className="mx-auto max-w-lg py-12">
          <div className="surface-card p-6 sm:p-8 text-center space-y-5">
            <div className="mx-auto size-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <AlertTriangle className="size-6" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-medium tracking-tight text-foreground">
                Workspace Recovery Needed
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {workspaceRecoveryError ||
                  'Your account is signed in, but we could not locate or provision an owner workspace for your account.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void loadData()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer"
              >
                <RefreshCw className="size-3.5" />
                <span>Retry Workspace Setup</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer"
              >
                <UserIcon className="size-3.5" />
                <span>Account Profile</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
              >
                <LogOut className="size-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (isStaff && !isStaffRoute(currentPath)) {
      return null;
    }

    if (currentPath === '/dashboard') {
      return (
        <DashboardPage
          key={activeWorkspace?.id || 'default'}
          connections={connections}
          onNavigate={navigate}
        />
      );
    }

    if (currentPath.startsWith('/connect/')) {
      const channelKey = currentPath.split('/')[2] || 'whatsapp';
      return (
        <ConnectChannelPage
          channelKey={channelKey}
          agents={agents}
          workspaceId={activeWorkspace?.id || null}
          onNavigate={navigate}
          onConnectionCreated={handleConnectionCreated}
          onRefreshConnections={refreshConnections}
        />
      );
    }

    if (currentPath.startsWith('/channels/')) {
      const connectionId = currentPath.split('/')[2] || '';
      return (
        <ChannelSettingsPage
          connectionId={connectionId}
          connections={connections}
          agents={agents}
          workspaceId={activeWorkspace?.id || null}
          onNavigate={navigate}
          onConnectionUpdated={handleConnectionUpdated}
          onRefreshConnections={refreshConnections}
        />
      );
    }

    if (currentPath === '/agents') {
      return (
        <AgentsPage
          agents={agents}
          onNavigate={navigate}
          onAgentCreated={handleAgentCreated}
          onAgentUpdated={handleAgentUpdated}
          onAgentDeleted={handleAgentDeleted}
        />
      );
    }

    if (currentPath.startsWith('/agents/')) {
      const agentId = currentPath.split('/')[2] || '';
      return (
        <AgentDetailPage
          agentId={agentId}
          agents={agents}
          connections={connections}
          onNavigate={navigate}
          onAgentCreated={handleAgentCreated}
          onAgentUpdated={handleAgentUpdated}
          onAgentDeleted={handleAgentDeleted}
        />
      );
    }

    if (currentPath === '/inbox') {
      return (
        <InboxPage
          key={activeWorkspace?.id || 'default'}
          workspaceId={activeWorkspace?.id || null}
          conversations={conversations}
          onUpdateConversation={handleUpdateConversation}
          onHideConversation={handleHideConversation}
        />
      );
    }

    if (currentPath === '/billing' || currentPath === '/billing-tokens') {
      return <BillingPage />;
    }

    if (currentPath === '/profile') {
      return (
        <ProfilePage
          key={activeWorkspace?.id || 'default'}
          user={user}
          agents={agents}
          connections={connections}
          activeWorkspace={activeWorkspace}
          workspaceRecoveryError={workspaceRecoveryError}
          onRetryWorkspace={() => void loadData()}
          onSwitchWorkspace={handleSwitchWorkspace}
          onLeftWorkspace={handleLeftWorkspace}
          onUserUpdated={(updated) => {
            setUser(updated);
            const updatedBiz =
              typeof updated?.businessName === 'string'
                ? updated.businessName.trim()
                : '';
            if (
              activeWorkspace &&
              !isStaff &&
              updatedBiz &&
              updatedBiz !== 'My Business' &&
              updatedBiz !== 'My Workspace'
            ) {
              saveWorkspaceNameHint(activeWorkspace.id, updatedBiz);
              if (updated?.id) {
                setActiveWorkspaceId(updated.id, activeWorkspace.id, updatedBiz);
              }
              setActiveWorkspace((prev) =>
                prev ? { ...prev, name: updatedBiz } : prev
              );
            }
            if (supabase && updated?.id) {
              void getOwnerWorkspace(updated.id)
                .then((ws) => {
                  if (ws) {
                    setActiveWorkspace(ws);
                    setWorkspaceRecoveryError(null);
                  }
                })
                .catch(() => {});
            }
          }}
          onAccountDeleted={handleAccountDeleted}
          onNavigate={navigate}
          onSignOut={handleSignOut}
        />
      );
    }

    // Default fallback to dashboard if signed in (or recovery view if no workspace), else landing
    if (user) {
      if (supabase && !activeWorkspace) {
        return (
          <div className="mx-auto max-w-lg py-12">
            <div className="surface-card p-6 sm:p-8 text-center space-y-5">
              <div className="mx-auto size-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <AlertTriangle className="size-6" />
              </div>
              <div className="space-y-2">
                <h1 className="text-2xl font-medium tracking-tight text-foreground">
                  Workspace Recovery Needed
                </h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {workspaceRecoveryError ||
                    'Your account is signed in, but we could not locate or provision an owner workspace for your account.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer"
                >
                  <RefreshCw className="size-3.5" />
                  <span>Retry Workspace Setup</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer"
                >
                  <UserIcon className="size-3.5" />
                  <span>Account Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
                >
                  <LogOut className="size-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <DashboardPage
          key={activeWorkspace?.id || 'default'}
          connections={connections}
          onNavigate={navigate}
        />
      );
    }

    return <LandingPage onNavigate={navigate} isAuthenticated={false} />;
  };

  const isFullBleedPublicPage = isPublicRoute(currentPath);

  return (
    <div className="min-h-screen bg-background text-foreground antialiased font-sans selection:bg-primary/20 selection:text-primary transition-colors">
      <Toaster position="top-right" richColors theme={theme as 'light' | 'dark'} />

      {/* Header */}
      <Header
        user={user}
        isStaff={isStaff}
        currentPath={currentPath}
        onNavigate={navigate}
        onSignOut={handleSignOut}
      />

      {/* Main View Container */}
      <main
        className={
          isFullBleedPublicPage
            ? ''
            : 'mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8'
        }
      >
        {supabase && user && activeWorkspace && !isLoading && !isFullBleedPublicPage && (
          <TeamInviteBanner userId={user.id} onJoined={handleSwitchWorkspace} />
        )}
        {renderCurrentView()}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}
