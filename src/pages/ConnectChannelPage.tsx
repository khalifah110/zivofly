import React, { useState, useEffect, useRef } from 'react';
import {
  Check,
  Lock,
  ExternalLink,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Settings,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { CHANNELS } from '../lib/channels';
import { Agent, ChannelConnection, WhatsAppConnectResult } from '../types';
import { apiFetch } from '../lib/api';
import { MetaOAuthModal } from '../components/MetaOAuthModal';
import {
  loadMetaFacebookSdk,
  isMetaFacebookSdkReady,
  startWhatsAppEmbeddedSignup,
  WhatsAppEmbeddedSignupError,
  ActiveWhatsAppSignupHandle,
  WhatsAppEmbeddedSignupPayload,
} from '../lib/metaWhatsAppEmbeddedSignup';
import { connectWhatsAppEmbeddedSignup, updateSupabaseConnection } from '../lib/supabaseService';
import { beginInstagramLogin, consumeInstagramLoginResult } from '../lib/instagramLogin';
import { beginMessengerLogin, consumeMessengerLoginResult } from '../lib/messengerLogin';

interface ConnectChannelPageProps {
  channelKey: string;
  agents: Agent[];
  workspaceId: string | null;
  onNavigate: (path: string) => void;
  onConnectionCreated: (newConn: ChannelConnection) => void;
  onRefreshConnections?: () => Promise<void>;
}

type WhatsAppConnectPhase =
  | 'idle'
  | 'awaiting_meta'
  | 'awaiting_pin'
  | 'verifying_backend'
  | 'connected'
  | 'error';

export const ConnectChannelPage: React.FC<ConnectChannelPageProps> = ({
  channelKey,
  agents,
  workspaceId,
  onNavigate,
  onConnectionCreated,
  onRefreshConnections,
}) => {
  const channel = CHANNELS[channelKey] || CHANNELS.whatsapp;
  const isWhatsApp = channel.key === 'whatsapp';
  const isCall = channel.key === 'call';
  const isInstagramChannel = channel.key === 'instagram';
  const isMessengerChannel = channel.key === 'messenger';
  // Channels with a real Meta login (Instagram Business Login / Facebook Page login)
  const isRealMetaLogin = isInstagramChannel || isMessengerChannel;
  const metaLoginLabel = isMessengerChannel ? 'Facebook' : 'Instagram';
  const isMeta =
    channel.key === 'instagram' ||
    channel.key === 'messenger' ||
    channel.key === 'tiktok';

  const [step, setStep] = useState(0);
  const [accountHandle, setAccountHandle] = useState('');

  const [trainingOptions, setTrainingOptions] = useState({
    bio: true,
    posts: true,
    messages: true,
  });

  // Non-WhatsApp Meta modal state (Instagram & Messenger)
  const [isMetaOAuthModalOpen, setIsMetaOAuthModalOpen] = useState(false);
  const [metaOAuthConnected, setMetaOAuthConnected] = useState(false);
  const [metaOAuthData, setMetaOAuthData] = useState<{
    businessName?: string;
    accountHandle?: string;
  } | null>(null);

  // Real Meta WhatsApp Embedded Signup state
  const [sdkStatus, setSdkStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    isWhatsApp && isMetaFacebookSdkReady() ? 'ready' : 'idle'
  );
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [whatsAppPhase, setWhatsAppPhase] = useState<WhatsAppConnectPhase>('idle');
  const [whatsAppError, setWhatsAppError] = useState<string | null>(null);
  const [whatsAppConnectedResult, setWhatsAppConnectedResult] =
    useState<WhatsAppConnectResult | null>(null);
  const [pendingMetaSummary, setPendingMetaSummary] = useState<{
    businessName?: string;
    phoneNumber?: string;
  } | null>(null);
  const [registrationPin, setRegistrationPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinValidationError, setPinValidationError] = useState<string | null>(null);
  const activeSignupRef = useRef<ActiveWhatsAppSignupHandle | null>(null);
  const pendingMetaSignupRef = useRef<WhatsAppEmbeddedSignupPayload | null>(null);

  // Real Instagram Business Login / Facebook Page login state (username holds the Page name for Messenger)
  const [instagramConnecting, setInstagramConnecting] = useState(false);
  const [instagramError, setInstagramError] = useState<string | null>(null);
  const [instagramLogin, setInstagramLogin] = useState<{
    connectionId: string;
    username: string;
  } | null>(null);

  const [selectedAgentId, setSelectedAgentId] = useState(agents[0]?.id || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset wizard state if channel changes
  useEffect(() => {
    setStep(0);
    setWhatsAppPhase('idle');
    setWhatsAppError(null);
    setWhatsAppConnectedResult(null);
    setPendingMetaSummary(null);
    setRegistrationPin('');
    setShowPin(false);
    setPinValidationError(null);
    pendingMetaSignupRef.current = null;
    activeSignupRef.current?.cancel();
    activeSignupRef.current = null;
    setInstagramLogin(null);
    setInstagramError(null);
    setInstagramConnecting(false);
  }, [channel.key]);

  // Keep selectedAgentId in sync with workspace agents
  useEffect(() => {
    if (agents.length > 0 && !agents.some((a) => a.id === selectedAgentId)) {
      setSelectedAgentId(agents[0].id);
    } else if (agents.length === 0 && selectedAgentId) {
      setSelectedAgentId('');
    }
  }, [agents, selectedAgentId]);

  // Preload official Meta JavaScript SDK when viewing the WhatsApp connect flow
  // so `FB.login` executes directly inside the customer's click gesture without popup blocking.
  useEffect(() => {
    if (!isWhatsApp) return;

    let cancelled = false;
    if (isMetaFacebookSdkReady()) {
      setSdkStatus('ready');
      setSdkError(null);
      return;
    }

    setSdkStatus('loading');
    setSdkError(null);

    loadMetaFacebookSdk()
      .then(() => {
        if (cancelled) return;
        setSdkStatus('ready');
        setSdkError(null);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setSdkStatus('error');
        setSdkError(
          err?.message ||
            'Unable to load the Meta JavaScript SDK. Please check your connection or tracker blocker.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [isWhatsApp]);

  // Clean up active Embedded Signup listener and transient signup/PIN data on unmount
  useEffect(() => {
    return () => {
      activeSignupRef.current?.cancel();
      activeSignupRef.current = null;
      pendingMetaSignupRef.current = null;
    };
  }, []);

  const handleRetryLoadSdk = async () => {
    setSdkStatus('loading');
    setSdkError(null);
    try {
      await loadMetaFacebookSdk();
      setSdkStatus('ready');
    } catch (err: any) {
      setSdkStatus('error');
      setSdkError(
        err?.message ||
          'Unable to load the Meta JavaScript SDK. Please disable tracker blockers for facebook.net and retry.'
      );
    }
  };

  const handleLaunchWhatsAppEmbeddedSignup = async () => {
    setWhatsAppError(null);
    setPinValidationError(null);
    setRegistrationPin('');
    setShowPin(false);
    pendingMetaSignupRef.current = null;
    setPendingMetaSummary(null);

    if (!workspaceId) {
      const msg =
        'No active workspace was found for your account. Please reload the page or check your Account Profile before connecting WhatsApp.';
      setWhatsAppError(msg);
      setWhatsAppPhase('error');
      toast.error(msg);
      return;
    }

    // Ensure Meta SDK is loaded before calling FB.login
    if (!isMetaFacebookSdkReady()) {
      setSdkStatus('loading');
      try {
        await loadMetaFacebookSdk();
        setSdkStatus('ready');
        setSdkError(null);
      } catch (err: any) {
        const msg =
          err?.message ||
          'Meta JavaScript SDK could not be loaded. Please try again.';
        setSdkStatus('error');
        setSdkError(msg);
        setWhatsAppError(msg);
        setWhatsAppPhase('error');
        toast.error(msg);
        return;
      }
    }

    activeSignupRef.current?.cancel();
    setWhatsAppPhase('awaiting_meta');

    let handle: ActiveWhatsAppSignupHandle;
    try {
      handle = startWhatsAppEmbeddedSignup();
      activeSignupRef.current = handle;
    } catch (err: any) {
      const msg =
        err?.message ||
        'Could not open Meta WhatsApp Embedded Signup. Please allow popups and try again.';
      setWhatsAppError(msg);
      setWhatsAppPhase('error');
      toast.error(msg);
      return;
    }

    try {
      const metaResult = await handle.promise;
      activeSignupRef.current = null;

      // Hold the captured Embedded Signup result in transient memory until the user enters their 6-digit PIN
      pendingMetaSignupRef.current = metaResult;
      setPendingMetaSummary({
        businessName: metaResult.business_name,
        phoneNumber: metaResult.display_phone_number,
      });
      setRegistrationPin('');
      setPinValidationError(null);
      setWhatsAppError(null);
      setWhatsAppPhase('awaiting_pin');
      toast.info('Meta authorization complete. Enter your 6-digit WhatsApp registration PIN to finish.');
    } catch (err: any) {
      activeSignupRef.current = null;
      pendingMetaSignupRef.current = null;
      setPendingMetaSummary(null);

      if (
        err instanceof WhatsAppEmbeddedSignupError &&
        err.code === 'cancelled'
      ) {
        setWhatsAppPhase('idle');
        setWhatsAppError(err.message);
        toast.info('WhatsApp signup was not completed.');
        return;
      }

      const message =
        err?.message ||
        'Could not complete WhatsApp signup. Please try again.';
      setWhatsAppPhase('error');
      setWhatsAppError(message);
      toast.error(message);
    }
  };

  const handleSubmitWhatsAppPin = async (e?: React.FormEvent) => {
    e?.preventDefault();

    const metaResult = pendingMetaSignupRef.current;
    if (!metaResult || !workspaceId) {
      setWhatsAppPhase('error');
      setWhatsAppError(
        'Meta signup details are no longer active. Please restart Meta Embedded Signup.'
      );
      setRegistrationPin('');
      return;
    }

    const pinToSubmit = registrationPin.trim();
    if (!/^\d{6}$/.test(pinToSubmit)) {
      const msg = 'Please enter a valid 6-digit numeric WhatsApp registration PIN.';
      setPinValidationError(msg);
      return;
    }

    // Clear the PIN from component input state immediately on submission
    setRegistrationPin('');
    setShowPin(false);
    setPinValidationError(null);
    setWhatsAppError(null);
    setWhatsAppPhase('verifying_backend');

    try {
      const backendResult = await connectWhatsAppEmbeddedSignup({
        code: metaResult.code,
        workspaceId,
        agentId: selectedAgentId || null,
        wabaId: metaResult.waba_id,
        phoneNumberId: metaResult.phone_number_id,
        phoneNumber: metaResult.display_phone_number,
        displayName: metaResult.business_name,
        pin: pinToSubmit,
      });

      if (backendResult.success !== true) {
        throw new Error('WhatsApp registration could not be verified by the server.');
      }

      pendingMetaSignupRef.current = null;
      setPendingMetaSummary(null);

      const selectedAgentObj = agents.find((a) => a.id === selectedAgentId);
      const enrichedConnection: ChannelConnection = {
        ...backendResult.connection,
        agent_id: backendResult.connection.agent_id ?? (selectedAgentId || null),
        agents:
          backendResult.connection.agents ||
          (selectedAgentObj ? { name: selectedAgentObj.name } : undefined),
      };

      const finalResult: WhatsAppConnectResult = {
        ...backendResult,
        connection: enrichedConnection,
      };

      onConnectionCreated(enrichedConnection);
      if (onRefreshConnections) {
        await onRefreshConnections();
      }

      setWhatsAppConnectedResult(finalResult);
      setWhatsAppPhase('connected');
      setStep(2);

      const label =
        finalResult.displayName || finalResult.phoneNumber || 'WhatsApp Business';
      toast.success(`Connected ${label} successfully!`);
    } catch (err: any) {
      const message =
        err?.message ||
        'Could not complete WhatsApp registration. Please try again.';
      setWhatsAppError(message);
      setWhatsAppPhase(pendingMetaSignupRef.current ? 'awaiting_pin' : 'error');
      toast.error(message);
    } finally {
      setRegistrationPin('');
    }
  };

  const handleCancelPendingSignup = () => {
    activeSignupRef.current?.cancel();
    activeSignupRef.current = null;
    pendingMetaSignupRef.current = null;
    setPendingMetaSummary(null);
    setRegistrationPin('');
    setShowPin(false);
    setPinValidationError(null);
    setWhatsAppPhase('idle');
  };

  // --- Non-WhatsApp channel handlers (Instagram, Messenger, TikTok, Call) ---
  const isMetaWindowStep =
    !isWhatsApp && channel.steps[step] === 'Confirm it in the secure Meta window';

  const handleMetaOAuthSuccess = (data: {
    businessName: string;
    accountHandle?: string;
  }) => {
    setMetaOAuthConnected(true);
    setMetaOAuthData(data);
    toast.success('Confirmed in the secure Meta window!');
  };

  const handleConnectInstagram = () => {
    if (instagramConnecting) return;
    setInstagramConnecting(true);
    setInstagramError(null);
    // Sends this tab to Instagram or Facebook; it comes back to this page when done.
    const begin = isMessengerChannel ? beginMessengerLogin : beginInstagramLogin;
    begin({ workspaceId, agentId: selectedAgentId || null }).catch((err) => {
      const message = err instanceof Error ? err.message : `Could not start ${metaLoginLabel} login.`;
      setInstagramError(message);
      toast.error(message);
      setInstagramConnecting(false);
    });
  };

  // Pick up the result when Instagram or Facebook sends the user back to this page.
  useEffect(() => {
    if (channel.key === 'messenger') {
      const fb = consumeMessengerLoginResult();
      if (!fb) return;
      if (fb.agentId) setSelectedAgentId(fb.agentId);
      if (fb.status === 'success' && fb.connectionId) {
        setInstagramLogin({ connectionId: fb.connectionId, username: fb.pageName });
        if (fb.pageName) setAccountHandle(fb.pageName);
        toast.success(
          fb.pageCount > 1
            ? `Connected ${fb.pageCount} Facebook Pages`
            : fb.pageName
            ? `Connected ${fb.pageName}`
            : 'Facebook Page connected'
        );
        void onRefreshConnections?.();
      } else {
        const message = fb.message || 'Facebook connection failed.';
        setInstagramError(message);
        toast.error(message);
      }
      return;
    }
    if (channel.key !== 'instagram') return;
    const result = consumeInstagramLoginResult();
    if (!result) return;
    if (result.agentId) setSelectedAgentId(result.agentId);
    if (result.status === 'success' && result.connectionId) {
      setInstagramLogin({ connectionId: result.connectionId, username: result.username });
      if (result.username) setAccountHandle(`@${result.username}`);
      toast.success(
        result.username ? `Connected @${result.username}` : 'Instagram account connected'
      );
      void onRefreshConnections?.();
    } else {
      const message = result.message || 'Instagram connection failed.';
      setInstagramError(message);
      toast.error(message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.key]);

  const handleNext = () => {
    if (isWhatsApp) {
      if (step === 0) {
        setStep(1);
        return;
      }
      if (step === 1) {
        if (whatsAppConnectedResult?.success) {
          setStep(2);
        } else {
          void handleLaunchWhatsAppEmbeddedSignup();
        }
        return;
      }
      onNavigate('/dashboard');
      return;
    }

    if (isRealMetaLogin && step === 0 && !instagramLogin) {
      toast.error(`Please sign in with ${metaLoginLabel} first`);
      return;
    }
    if (step === 0 && !accountHandle.trim()) {
      toast.error('Please enter an account or phone number');
      return;
    }
    if (isMetaWindowStep && !metaOAuthConnected) {
      setIsMetaOAuthModalOpen(true);
      toast.info('Please confirm your account in the secure Meta window first');
      return;
    }
    if (step < channel.steps.length - 1) {
      setStep(step + 1);
    } else {
      void handleFinishNonWhatsApp();
    }
  };

  const handleFinishNonWhatsApp = async () => {
    setIsSubmitting(true);

    // Real Instagram / Facebook: the connection already exists, so just save the chosen agent and settings.
    if (isRealMetaLogin && instagramLogin) {
      try {
        const updated = await updateSupabaseConnection(instagramLogin.connectionId, {
          agent_id: selectedAgentId || null,
          status: 'connected',
          reply_dms: true,
          reply_comments: true,
          reply_tags: isInstagramChannel,
          always_on: true,
        });
        onConnectionCreated(updated);
        await onRefreshConnections?.();
        toast.success(`Connected ${channel.name} successfully!`);
        onNavigate('/dashboard');
      } catch {
        toast.error('Could not complete setup. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    try {
      const connRes = await apiFetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: channel.key,
          display_name: accountHandle,
          handle: accountHandle,
          agent_id: selectedAgentId || null,
          reply_dms: true,
          reply_comments: channel.supportsComments,
          reply_tags: channel.key === 'instagram' || channel.key === 'tiktok',
          comment_keywords: ['price', 'cost', 'hours', 'book'],
          always_on: true,
          meta_oauth_connected: metaOAuthConnected,
        }),
      });

      if (connRes.ok) {
        const connData = await connRes.json();
        onConnectionCreated(connData.data);
        toast.success(`Connected ${channel.name} successfully!`);
        onNavigate('/dashboard');
      } else {
        toast.error('Failed to create connection');
      }
    } catch {
      toast.error('Could not complete setup. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedAgent = agents.find((a) => a.id === selectedAgentId);
  const isWhatsAppBusy =
    whatsAppPhase === 'awaiting_meta' || whatsAppPhase === 'verifying_backend';

  return (
    <div className="mx-auto max-w-2xl">
      <button
        onClick={() => onNavigate('/dashboard')}
        className="text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
      >
        ← All channels
      </button>

      <h1 className="mt-4 text-4xl font-normal tracking-tight text-foreground">
        Connect {channel.name}
      </h1>
      <p className="mt-2 text-muted-foreground">{channel.tagline}</p>

      {/* Steps Pill List */}
      <ol className="mt-8 flex flex-wrap gap-2">
        {channel.steps.map((stepLabel, idx) => (
          <li
            key={stepLabel}
            className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors ${
              idx === step
                ? 'border-primary bg-accent text-accent-foreground font-medium'
                : idx < step
                ? 'border-border text-muted-foreground'
                : 'border-border text-muted-foreground/70'
            }`}
          >
            {idx < step || (isWhatsApp && idx === 2 && whatsAppConnectedResult?.success) ? (
              <Check className="size-3 text-primary" />
            ) : (
              <span>{idx + 1}</span>
            )}
            <span>{stepLabel}</span>
          </li>
        ))}
      </ol>

      {/* Step Content Card */}
      <div className="surface-card mt-6 p-7">
        {/* ================= WHATSAPP REAL EMBEDDED SIGNUP FLOW ================= */}
        {isWhatsApp ? (
          <>
            {step === 0 && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <h2 className="text-2xl font-medium tracking-tight text-foreground">
                    {channel.steps[0]}
                  </h2>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Choose which AI agent will answer incoming WhatsApp messages. In the next step, you will select your official WhatsApp Business Account and phone number directly in Meta.
                  </p>
                </div>

                {agents.length > 0 ? (
                  <div className="space-y-2.5">
                    {agents.map((ag) => (
                      <label
                        key={ag.id}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition-colors ${
                          selectedAgentId === ag.id
                            ? 'border-primary bg-accent'
                            : 'border-border hover:bg-accent/40'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="whatsappAgent"
                            checked={selectedAgentId === ag.id}
                            onChange={() => setSelectedAgentId(ag.id)}
                            className="size-4 accent-primary"
                          />
                          <span className="text-sm font-medium text-foreground">
                            {ag.name}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground line-clamp-1 max-w-[200px]">
                          {ag.roleAndDuties}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-secondary/30 p-5 text-sm text-muted-foreground">
                    No agents found in your workspace yet. You can still connect your WhatsApp Business number now and assign an agent later from channel settings.
                  </div>
                )}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <h2 className="text-2xl font-medium tracking-tight text-foreground">
                  {channel.steps[1]}
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Launch Meta&apos;s official WhatsApp Embedded Signup window to authorize Zivofly and select your WhatsApp Business Account and phone number. Your Meta password and access tokens are never exposed to the browser.
                </p>

                <div className="rounded-xl border border-border bg-secondary/30 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="size-8 rounded-full bg-[#0866FF]/10 text-[#0866FF] flex items-center justify-center font-bold text-xs shrink-0">
                        M
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          Meta WhatsApp Embedded Signup
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          WhatsApp Business Cloud API authorization
                        </p>
                      </div>
                    </div>

                    {whatsAppPhase === 'verifying_backend' ||
                    whatsAppPhase === 'awaiting_meta' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-1 text-xs font-medium text-blue-600 border border-blue-500/20">
                        <Loader2 className="size-3 animate-spin" />
                        {whatsAppPhase === 'verifying_backend'
                          ? 'Registering'
                          : 'Waiting for Meta'}
                      </span>
                    ) : whatsAppPhase === 'awaiting_pin' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 border border-emerald-500/20">
                        <KeyRound className="size-3" />
                        PIN Required
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 border border-amber-500/20">
                        <Lock className="size-3" />
                        Ready
                      </span>
                    )}
                  </div>

                  <div className="rounded-lg bg-background border border-border p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Assigned agent:</span>
                      <span className="font-medium text-foreground">
                        {selectedAgent?.name || 'No agent assigned'}
                      </span>
                    </div>
                    {pendingMetaSummary?.businessName && (
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Business account:</span>
                        <span className="font-medium text-foreground">
                          {pendingMetaSummary.businessName}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Phone number:</span>
                      <span className="font-medium text-foreground">
                        {pendingMetaSummary?.phoneNumber ||
                          (whatsAppPhase === 'awaiting_pin'
                            ? 'Selected in Meta'
                            : 'Selected inside Meta Embedded Signup')}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Token exchange:</span>
                      <span className="text-foreground">
                        Verified &amp; encrypted server-side
                      </span>
                    </div>
                  </div>

                  {sdkStatus === 'error' && sdkError && (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="size-4 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">{sdkError}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRetryLoadSdk()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer"
                      >
                        <RefreshCw className="size-3" />
                        <span>Retry loading Meta SDK</span>
                      </button>
                    </div>
                  )}

                  {whatsAppError && (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex items-start gap-2">
                      <AlertCircle className="size-4 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">{whatsAppError}</p>
                    </div>
                  )}

                  {whatsAppPhase === 'awaiting_meta' && (
                    <div className="rounded-xl border border-border bg-background p-4 text-xs text-muted-foreground space-y-3">
                      <div className="flex items-center gap-2.5 text-foreground font-medium">
                        <Loader2 className="size-4 animate-spin text-[#0866FF] shrink-0" />
                        <span>Complete signup in the Meta popup window</span>
                      </div>
                      <p className="leading-relaxed">
                        Sign in with Facebook, select or create your WhatsApp Business Account, and confirm your WhatsApp phone number. Next, you will enter your 6-digit WhatsApp registration PIN to activate the number.
                      </p>
                      <button
                        type="button"
                        onClick={handleCancelPendingSignup}
                        className="text-xs font-medium text-muted-foreground hover:text-foreground underline cursor-pointer"
                      >
                        Cancel waiting
                      </button>
                    </div>
                  )}

                  {whatsAppPhase === 'awaiting_pin' && (
                    <form
                      onSubmit={(e) => void handleSubmitWhatsAppPin(e)}
                      className="rounded-xl border border-emerald-500/25 bg-background p-4 space-y-4"
                      autoComplete="off"
                    >
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="size-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h4 className="text-xs font-semibold text-foreground">
                            Meta authorization captured — enter your 6-digit registration PIN
                          </h4>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Enter the 6-digit PIN for your WhatsApp Business number (existing two-step verification PIN or a new 6-digit PIN to register this number with Cloud API).
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="whatsapp-registration-pin"
                          className="text-xs font-medium text-foreground block"
                        >
                          6-digit WhatsApp registration PIN
                        </label>
                        <div className="relative">
                          <KeyRound className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="whatsapp-registration-pin"
                            name="wa_registration_pin"
                            type={showPin ? 'text' : 'password'}
                            inputMode="numeric"
                            pattern="\d{6}"
                            maxLength={6}
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            value={registrationPin}
                            onChange={(e) => {
                              const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                              setRegistrationPin(digitsOnly);
                              if (pinValidationError) {
                                setPinValidationError(null);
                              }
                            }}
                            placeholder="••••••"
                            className="w-full rounded-lg border border-border bg-background pl-9 pr-10 py-2.5 text-sm font-mono tracking-[0.35em] text-foreground focus:border-primary focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPin((prev) => !prev)}
                            aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            {showPin ? (
                              <EyeOff className="size-4" />
                            ) : (
                              <Eye className="size-4" />
                            )}
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={pinValidationError ? 'text-destructive font-medium' : 'text-muted-foreground'}>
                            {pinValidationError || 'Must be exactly 6 numeric digits.'}
                          </span>
                          <span className="font-mono text-muted-foreground">
                            {registrationPin.length}/6
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <button
                          type="submit"
                          id="submit-whatsapp-pin-btn"
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0866FF] hover:bg-[#0055D6] py-2.5 px-4 text-sm font-semibold text-white shadow-sm transition-all cursor-pointer"
                        >
                          <span>Complete WhatsApp Registration</span>
                          <CheckCircle2 className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLaunchWhatsAppEmbeddedSignup()}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card hover:bg-accent py-2.5 px-3.5 text-xs font-medium text-foreground transition-colors cursor-pointer"
                        >
                          <RefreshCw className="size-3.5" />
                          <span>Restart Meta Signup</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {whatsAppPhase === 'verifying_backend' && (
                    <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-xs text-muted-foreground space-y-2">
                      <div className="flex items-center gap-2.5 text-foreground font-medium">
                        <Loader2 className="size-4 animate-spin text-[#0866FF] shrink-0" />
                        <span>Verifying and registering your WhatsApp number…</span>
                      </div>
                      <p className="leading-relaxed">
                        Exchanging your authorization code, registering your phone number with your PIN, verifying your WABA, subscribing webhooks, and saving your workspace connection securely.
                      </p>
                    </div>
                  )}

                  {whatsAppPhase !== 'awaiting_pin' && (
                    <>
                      <button
                        type="button"
                        id="connect-whatsapp-meta-btn"
                        disabled={isWhatsAppBusy || sdkStatus === 'loading'}
                        onClick={() => void handleLaunchWhatsAppEmbeddedSignup()}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0866FF] hover:bg-[#0055D6] py-3 px-4 text-sm font-semibold text-white shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {sdkStatus === 'loading' ? (
                          <>
                            <Loader2 className="size-4 animate-spin" />
                            <span>Loading Meta SDK…</span>
                          </>
                        ) : whatsAppPhase === 'awaiting_meta' ? (
                          <>
                            <Loader2 className="size-4 animate-spin" />
                            <span>Waiting for Meta Signup…</span>
                          </>
                        ) : whatsAppPhase === 'verifying_backend' ? (
                          <>
                            <Loader2 className="size-4 animate-spin" />
                            <span>Registering WhatsApp…</span>
                          </>
                        ) : (
                          <>
                            <span>
                              {whatsAppError
                                ? 'Retry WhatsApp Embedded Signup'
                                : 'Connect WhatsApp with Meta'}
                            </span>
                            <ExternalLink className="size-4" />
                          </>
                        )}
                      </button>

                      <p className="text-[11px] text-center text-muted-foreground">
                        Clicking opens Meta&apos;s official WhatsApp Embedded Signup popup. Please allow popups if prompted.
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}

            {step === 2 && whatsAppConnectedResult?.success && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="size-10 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="size-6" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-medium tracking-tight text-foreground">
                        WhatsApp Connected
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Verified and linked to your workspace via Meta Cloud API
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-600 border border-emerald-500/20">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    Connected
                  </span>
                </div>

                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-5 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Channel:</span>
                    <span className="font-medium text-foreground">WhatsApp</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Business name:</span>
                    <span className="font-medium text-foreground">
                      {whatsAppConnectedResult.displayName ||
                        whatsAppConnectedResult.connection.display_name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">WhatsApp number:</span>
                    <span className="font-medium text-foreground">
                      {whatsAppConnectedResult.phoneNumber ||
                        whatsAppConnectedResult.connection.handle ||
                        'Connected'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Status:</span>
                    <span className="font-medium text-emerald-600">Connected</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Selected AI agent:</span>
                    <span className="font-medium text-foreground">
                      {whatsAppConnectedResult.connection.agents?.name ||
                        selectedAgent?.name ||
                        'No agent assigned'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          /* ================= EXISTING NON-WHATSAPP CHANNELS (INSTAGRAM, MESSENGER, TIKTOK, CALL) ================= */
          <>
            {step === 0 && (
              <div className="space-y-4">
                <h2 className="text-2xl font-medium tracking-tight text-foreground">
                  {channel.steps[0]}
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {isMeta ? (
                    <>
                      We open a secure {channel.name} window. You approve access there —
                      your password never reaches us.
                    </>
                  ) : (
                    'Enter the business number your customers already call.'
                  )}
                </p>

                {isRealMetaLogin ? (
                  !instagramLogin ? (
                    <div className="rounded-xl border border-border bg-secondary/30 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="size-8 rounded-full bg-[#0866FF]/10 text-[#0866FF] flex items-center justify-center font-bold text-xs">
                            M
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-foreground">
                              {isMessengerChannel ? 'Facebook Page Login' : 'Instagram Business Login'}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              Official authorization window via Meta Platforms
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 border border-amber-500/20">
                          <Lock className="size-3" />
                          Pending
                        </span>
                      </div>

                      {instagramError && (
                        <div className="flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-600">
                          <AlertCircle className="size-4 shrink-0" />
                          <span>{instagramError}</span>
                        </div>
                      )}

                      <p className="text-xs text-muted-foreground leading-relaxed">
                        In the Meta window, pick the {isMessengerChannel ? 'Facebook Pages' : 'Instagram professional accounts'} you
                        want Zivofly to manage and allow every permission shown. Zivofly can only read and reply to messages
                        and comments for the accounts you explicitly grant here.
                      </p>

                      <button
                        type="button"
                        id={isMessengerChannel ? 'messenger-login-btn' : 'instagram-login-btn'}
                        onClick={handleConnectInstagram}
                        disabled={instagramConnecting}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0866FF] hover:bg-[#0055D6] py-3 px-4 text-sm font-semibold text-white shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {instagramConnecting ? (
                          <>
                            <Loader2 className="size-4 animate-spin" />
                            <span>Waiting for {metaLoginLabel}…</span>
                          </>
                        ) : (
                          <>
                            <span>Sign in with {metaLoginLabel}</span>
                            <ExternalLink className="size-4" />
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="size-8 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center">
                            <CheckCircle2 className="size-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-foreground">
                              {isMessengerChannel ? 'Facebook Page Connected' : 'Instagram Account Connected'}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {isMessengerChannel ? 'Verified via Facebook Page Login' : 'Verified via Instagram Business Login'}
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 border border-emerald-500/20">
                          <Check className="size-3" />
                          Authorized
                        </span>
                      </div>

                      <div className="rounded-lg bg-background/80 border border-emerald-500/20 p-3 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">
                            {isMessengerChannel ? 'Facebook Page:' : 'Verified Handle:'}
                          </span>
                          <span className="font-medium text-foreground">
                            {instagramLogin.username
                              ? isMessengerChannel
                                ? instagramLogin.username
                                : `@${instagramLogin.username}`
                              : 'Connected'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        id={isMessengerChannel ? 'messenger-relogin-btn' : 'instagram-relogin-btn'}
                        onClick={handleConnectInstagram}
                        disabled={instagramConnecting}
                        className="w-full flex items-center justify-center gap-2 rounded-xl border border-border bg-background hover:bg-accent py-2 px-3 text-xs font-medium text-foreground transition-colors cursor-pointer"
                      >
                        <RefreshCw className="size-3.5" />
                        <span>{isMessengerChannel ? 'Switch Facebook Page' : 'Switch Instagram account'}</span>
                      </button>
                    </div>
                  )
                ) : (
                <div className="space-y-2 pt-2">
                  <label htmlFor="account" className="text-xs font-medium text-foreground">
                    {channel.key === 'instagram'
                      ? 'Instagram username'
                      : channel.key === 'tiktok'
                      ? 'TikTok username'
                      : channel.key === 'messenger'
                      ? 'Facebook Page name'
                      : 'Business phone number'}
                  </label>
                  <input
                    id="account"
                    type="text"
                    value={accountHandle}
                    onChange={(e) => setAccountHandle(e.target.value)}
                    placeholder={
                      channel.key === 'instagram' || channel.key === 'tiktok'
                        ? '@yourbusiness'
                        : channel.key === 'messenger'
                        ? 'Your Business Page'
                        : '+1 (555) 000-0000'
                    }
                    className="w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
                )}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <h2 className="text-2xl font-medium tracking-tight text-foreground">
                  {channel.steps[1]}
                </h2>

                {isMetaWindowStep ? (
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Authorize Zivofly directly in the secure Meta window to connect your account. No API keys or passwords required.
                    </p>

                    {!metaOAuthConnected ? (
                      <div className="rounded-xl border border-border bg-secondary/30 p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className="size-8 rounded-full bg-[#0866FF]/10 text-[#0866FF] flex items-center justify-center font-bold text-xs">
                              M
                            </div>
                            <div>
                              <h3 className="text-sm font-semibold text-foreground">
                                Meta Authorization (OAuth 2.0)
                              </h3>
                              <p className="text-xs text-muted-foreground">
                                Official authorization window via Meta Platforms
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 border border-amber-500/20">
                            <Lock className="size-3" />
                            Pending
                          </span>
                        </div>

                        <button
                          type="button"
                          id="open-meta-oauth-btn"
                          onClick={() => setIsMetaOAuthModalOpen(true)}
                          className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0866FF] hover:bg-[#0055D6] py-3 px-4 text-sm font-semibold text-white shadow-sm transition-all cursor-pointer"
                        >
                          <span>Connect with Meta OAuth</span>
                          <ExternalLink className="size-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className="size-8 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center">
                              <CheckCircle2 className="size-5" />
                            </div>
                            <div>
                              <h3 className="text-sm font-semibold text-foreground">
                                Meta Account Connected
                              </h3>
                              <p className="text-xs text-muted-foreground">
                                Verified via secure Meta OAuth dialog
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 border border-emerald-500/20">
                            <Check className="size-3" />
                            Authorized
                          </span>
                        </div>

                        <div className="rounded-lg bg-background/80 border border-emerald-500/20 p-3 space-y-1.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Business:</span>
                            <span className="font-medium text-foreground">
                              {metaOAuthData?.businessName || 'Business Account'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Verified Handle:</span>
                            <span className="font-medium text-foreground">
                              {accountHandle || 'Connected'}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          id="reopen-meta-oauth-btn"
                          onClick={() => setIsMetaOAuthModalOpen(true)}
                          className="w-full flex items-center justify-center gap-2 rounded-xl border border-border bg-background hover:bg-accent py-2 px-3 text-xs font-medium text-foreground transition-colors cursor-pointer"
                        >
                          <RefreshCw className="size-3.5" />
                          <span>Re-open Meta window or switch account</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : !isCall ? (
                  <div className="space-y-3 pt-2">
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Choose what your agent may learn from. The more it knows, the better it
                      sounds like you.
                    </p>
                    {[
                      { key: 'bio', label: 'Profile and bio' },
                      { key: 'posts', label: 'Posts and captions' },
                      { key: 'messages', label: 'Previous conversations' },
                    ].map((item) => (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-4 hover:bg-accent/40 transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={trainingOptions[item.key as keyof typeof trainingOptions]}
                          onChange={(e) =>
                            setTrainingOptions((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="size-4 rounded accent-primary"
                        />
                        <span className="text-sm text-foreground font-medium">
                          {item.label}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-secondary/60 p-4 text-sm text-muted-foreground">
                    We send a one-time verification to {accountHandle || 'your number'} to
                    confirm you own the line.
                  </p>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <h2 className="text-2xl font-medium tracking-tight text-foreground">
                  {channel.steps[2]}
                </h2>

                {agents.length > 0 ? (
                  <div className="space-y-2.5">
                    {agents.map((ag) => (
                      <label
                        key={ag.id}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition-colors ${
                          selectedAgentId === ag.id
                            ? 'border-primary bg-accent'
                            : 'border-border hover:bg-accent/40'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="existingAgent"
                            checked={selectedAgentId === ag.id}
                            onChange={() => setSelectedAgentId(ag.id)}
                            className="size-4 accent-primary"
                          />
                          <span className="text-sm font-medium text-foreground">
                            {ag.name}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground line-clamp-1 max-w-[200px]">
                          {ag.roleAndDuties}
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-secondary/30 p-5 text-sm text-muted-foreground">
                    No agents found in your account yet. You can continue connecting this channel now and assign an agent later from channel settings.
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <h2 className="text-2xl font-medium tracking-tight text-foreground">
                  {channel.steps[3]}
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Ready to go live. Your AI agent will be connected to your account and
                  ready to assist customers around the clock.
                </p>

                <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Channel:</span>
                    <span className="font-medium text-foreground">{channel.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Account handle:</span>
                    <span className="font-medium text-foreground">{accountHandle}</span>
                  </div>
                  {metaOAuthConnected && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Meta OAuth:</span>
                      <span className="font-medium text-emerald-600 flex items-center gap-1">
                        <Check className="size-3" />
                        Verified
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Selected agent:</span>
                    <span className="font-medium text-foreground">
                      {selectedAgent?.name || 'No agent assigned'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Action Buttons */}
        <div className="mt-8 flex items-center justify-between border-t border-border pt-5">
          {isWhatsApp && step === 2 && whatsAppConnectedResult?.success ? (
            <>
              {whatsAppConnectedResult.connection.id ? (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`/channels/${whatsAppConnectedResult.connection.id}`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm text-foreground hover:bg-accent transition-colors cursor-pointer"
                >
                  <Settings className="size-3.5" />
                  <span>Channel settings</span>
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={() => onNavigate('/dashboard')}
                className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer"
              >
                Go to Dashboard
              </button>
            </>
          ) : (
            <>
              {step > 0 ? (
                <button
                  type="button"
                  disabled={isWhatsAppBusy}
                  onClick={() => {
                    if (isWhatsApp) {
                      setWhatsAppError(null);
                      setPinValidationError(null);
                      setRegistrationPin('');
                      setShowPin(false);
                      pendingMetaSignupRef.current = null;
                      setPendingMetaSummary(null);
                      setWhatsAppPhase('idle');
                    }
                    setStep(step - 1);
                  }}
                  className="rounded-lg border border-border px-4 py-2 text-sm text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
                >
                  Back
                </button>
              ) : (
                <div />
              )}

              {!(isWhatsApp && step === 1) && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleNext}
                  className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting
                    ? 'Connecting…'
                    : step === channel.steps.length - 1
                    ? 'Finish and go live'
                    : 'Continue'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* MetaOAuthModal only for Instagram and Messenger */}
      {!isWhatsApp && (channel.key === 'instagram' || channel.key === 'messenger') && (
        <MetaOAuthModal
          isOpen={isMetaOAuthModalOpen}
          onClose={() => setIsMetaOAuthModalOpen(false)}
          platform={channel.key}
          accountHandle={accountHandle}
          onOAuthSuccess={handleMetaOAuthSuccess}
        />
      )}
    </div>
  );
};
