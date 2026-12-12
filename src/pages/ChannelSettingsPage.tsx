import React, { useState, useEffect } from 'react';
import { AlertCircle, AlertTriangle, Loader2, Plus, RefreshCw, Trash2, Unplug, X } from 'lucide-react';
import { toast } from 'sonner';
import { CHANNELS } from '../lib/channels';
import { Agent, ChannelConnection, CommentReplyRule, MentionReplyRule } from '../types';
import { apiFetch } from '../lib/api';
import { disconnectWhatsAppConnection, manageChannelConnection } from '../lib/supabaseService';

interface ChannelSettingsPageProps {
  connectionId: string;
  connections: ChannelConnection[];
  agents: Agent[];
  workspaceId?: string | null;
  onNavigate: (path: string) => void;
  onConnectionUpdated: (updated: ChannelConnection) => void;
  onRefreshConnections?: () => Promise<void>;
}

export const ChannelSettingsPage: React.FC<ChannelSettingsPageProps> = ({
  connectionId,
  connections,
  agents,
  workspaceId,
  onNavigate,
  onConnectionUpdated,
  onRefreshConnections,
}) => {
  const connection = connections.find((c) => c.id === connectionId);

  const [form, setForm] = useState({
    display_name: '',
    agent_id: '',
    reply_dms: true,
    reply_comments: true,
    reply_tags: true,
    comment_keywords: '',
    tag_accounts: '',
    always_on: true,
    active_from: '09:00',
    active_to: '18:00',
    active_days: [0, 1, 2, 3, 4, 5, 6],
    timezone: 'America/New_York',
  });

  // Instagram / Facebook Page comment automation: "if a comment contains X, reply with Y"
  const [commentRules, setCommentRules] = useState<CommentReplyRule[]>([]);
  // Instagram @mentions: "when @handle mentions you, reply publicly with Y" (separate from comment rules)
  const [mentionRules, setMentionRules] = useState<MentionReplyRule[]>([]);

  const [saving, setSaving] = useState(false);
  const [isDisconnectDialogOpen, setIsDisconnectDialogOpen] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (connection) {
      setForm({
        display_name: connection.display_name || '',
        agent_id: connection.agent_id || '',
        reply_dms: connection.reply_dms ?? true,
        reply_comments: connection.reply_comments ?? true,
        reply_tags: connection.reply_tags ?? true,
        comment_keywords: (connection.comment_keywords || []).join(', '),
        tag_accounts: (connection.tag_accounts || []).join(', '),
        always_on: connection.always_on ?? true,
        active_from: connection.active_from || '09:00',
        active_to: connection.active_to || '18:00',
        active_days: connection.active_days || [0, 1, 2, 3, 4, 5, 6],
        timezone: connection.timezone || 'America/New_York',
      });
      setCommentRules(connection.comment_rules || []);
      setMentionRules(connection.mention_rules || []);
    }
  }, [connection]);

  const updateMentionRule = (index: number, changes: Partial<MentionReplyRule>) => {
    setMentionRules((prev) => prev.map((r, i) => (i === index ? { ...r, ...changes } : r)));
  };

  const updateRule = (index: number, changes: Partial<CommentReplyRule>) => {
    setCommentRules((prev) => prev.map((r, i) => (i === index ? { ...r, ...changes } : r)));
  };

  if (!connection) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <button
          onClick={() => onNavigate('/dashboard')}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← All channels
        </button>
        <p className="text-sm text-muted-foreground">Connection not found.</p>
      </div>
    );
  }

  const channelMeta = CHANNELS[connection.channel] || CHANNELS.whatsapp;
  // Keyword comment rules (reply publicly and/or by private message) for Instagram and Facebook Pages
  const hasCommentRules = connection.channel === 'instagram' || connection.channel === 'messenger';
  // @mentions of your account (Instagram only)
  const hasMentions = connection.channel === 'instagram';

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        ...form,
        comment_keywords: form.comment_keywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        tag_accounts: form.tag_accounts
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };

      if (hasCommentRules) {
        // Every rule needs both a keyword and a reply text (no AI-written rule replies)
        const cleanRules = commentRules
          .map((r) => ({ ...r, keyword: r.keyword.trim(), reply: r.reply.trim() }))
          .filter((r) => r.keyword || r.reply);
        if (cleanRules.some((r) => !r.keyword || !r.reply)) {
          toast.error('Each comment rule needs both a keyword and a reply. Fill in or remove the empty rule.');
          setSaving(false);
          return;
        }
        if (cleanRules.some((r) => !r.send_dm && !r.reply_publicly)) {
          toast.error('Each comment rule needs "Send as DM" or "Reply under comment" turned on');
          setSaving(false);
          return;
        }
        Object.assign(payload, {
          comment_rules: cleanRules,
          comment_keywords: cleanRules.map((r) => r.keyword),
        });
      }

      if (hasMentions) {
        const cleanMentionRules = mentionRules
          .map((r) => ({ handle: r.handle.trim().replace(/^@+/, '').toLowerCase(), reply: r.reply.trim() }))
          .filter((r) => r.handle || r.reply);
        if (cleanMentionRules.some((r) => !r.handle || !r.reply)) {
          toast.error('Each mention rule needs both an account handle and a reply. Fill in or remove the empty rule.');
          setSaving(false);
          return;
        }
        if (cleanMentionRules.some((r) => !/^[a-z0-9._]{1,30}$/.test(r.handle))) {
          toast.error('Account handles can only use letters, numbers, dots and underscores, e.g. @northstar_home.');
          setSaving(false);
          return;
        }
        Object.assign(payload, { mention_rules: cleanMentionRules });
      }

      const res = await apiFetch(`/api/connections/${connection.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        onConnectionUpdated(data.data);
        toast.success('Settings saved');
      } else {
        toast.error('Failed to save settings');
      }
    } catch {
      toast.error('Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (dayIndex: number) => {
    setForm((prev) => {
      const active = prev.active_days || [];
      const exists = active.includes(dayIndex);
      const nextDays = exists
        ? active.filter((d) => d !== dayIndex)
        : [...active, dayIndex].sort();
      return { ...prev, active_days: nextDays };
    });
  };

  const isWhatsApp = connection.channel === 'whatsapp';
  const isInstagram = connection.channel === 'instagram';
  const isMessenger = connection.channel === 'messenger';
  // Channels that support Disconnect / Reconnect / Delete data
  const canManageConnection = isWhatsApp || isInstagram || isMessenger;
  const channelName = channelMeta.name;
  const isConnected = connection.status === 'connected';

  const handleOpenDisconnectDialog = () => {
    setDisconnectError(null);
    setIsDisconnectDialogOpen(true);
  };

  const handleCloseDisconnectDialog = () => {
    if (isDisconnecting) return;
    setIsDisconnectDialogOpen(false);
    setDisconnectError(null);
  };

  const handleConfirmDisconnect = async () => {
    if (!connection || !canManageConnection) return;

    setIsDisconnecting(true);
    setDisconnectError(null);

    try {
      const result: { connection?: Partial<ChannelConnection>; message?: string } = isWhatsApp
        ? await disconnectWhatsAppConnection({
            connectionId: connection.id,
            workspaceId: workspaceId || connection.workspace_id || null,
          })
        : await manageChannelConnection({
            action: 'disconnect',
            connectionId: connection.id,
            workspaceId: workspaceId || connection.workspace_id || null,
          });

      const updatedConnection: ChannelConnection = {
        ...connection,
        ...(result.connection || {}),
        id: connection.id,
        status: 'disconnected',
      };

      onConnectionUpdated(updatedConnection);
      if (onRefreshConnections) {
        await onRefreshConnections();
      }

      setIsDisconnectDialogOpen(false);
      setDisconnectError(null);
      toast.success(
        result.message || `${channelName} has been disconnected from your workspace.`
      );
    } catch (err: any) {
      const message =
        err?.message ||
        `Could not disconnect ${channelName} right now. Please try again.`;
      setDisconnectError(message);
      toast.error(message);
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleOpenDeleteDialog = () => {
    setDeleteError(null);
    setIsDeleteDialogOpen(true);
  };

  const handleCloseDeleteDialog = () => {
    if (isDeleting) return;
    setIsDeleteDialogOpen(false);
    setDeleteError(null);
  };

  const handleConfirmDelete = async () => {
    if (!connection || !canManageConnection || isConnected) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      const result = await manageChannelConnection({
        action: 'delete',
        connectionId: connection.id,
        workspaceId: workspaceId || connection.workspace_id || null,
      });

      setIsDeleteDialogOpen(false);
      toast.success(
        result.message || `${channelName} and all its data have been permanently deleted.`
      );
      if (onRefreshConnections) {
        await onRefreshConnections();
      }
      onNavigate('/dashboard');
    } catch (err: any) {
      const message =
        err?.message ||
        `Could not delete ${channelName} data right now. Please try again.`;
      setDeleteError(message);
      toast.error(message);
    } finally {
      setIsDeleting(false);
    }
  };

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <button
        onClick={() => onNavigate('/dashboard')}
        className="text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
      >
        ← All channels
      </button>

      {/* Page Title & Save Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-4xl font-normal tracking-tight text-foreground">
              {channelMeta.name}
            </h1>
            {canManageConnection &&
              (isConnected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Connected
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  Disconnected
                </span>
              ))}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{connection.handle}</p>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      {/* Account Label & Agent Selection */}
      <div className="surface-card space-y-5 p-6">
        <div className="space-y-1.5">
          <label htmlFor="display" className="text-xs font-medium text-foreground">
            Account label
          </label>
          <input
            id="display"
            type="text"
            value={form.display_name}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, display_name: e.target.value }))
            }
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="agent" className="text-xs font-medium text-foreground">
            Agent answering here
          </label>
          <select
            id="agent"
            value={form.agent_id}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, agent_id: e.target.value }))
            }
            className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
          >
            <option value="">No agent</option>
            {agents.map((ag) => (
              <option key={ag.id} value={ag.id}>
                {ag.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* What it replies to (only for text/social channels like Instagram, Facebook, WhatsApp; phone calls exclusively receive voice calls) */}
      {connection.channel !== 'call' && (
        <div className="surface-card space-y-5 p-6">
          <h2 className="text-xl font-medium tracking-tight text-foreground">
            What it replies to
          </h2>

          <div className="flex items-center justify-between border-b border-border pb-4">
            <div>
              <div className="text-sm font-medium text-foreground">Direct messages</div>
              <div className="text-xs text-muted-foreground">
                Answer people who message you privately.
              </div>
            </div>
            <input
              type="checkbox"
              checked={form.reply_dms}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, reply_dms: e.target.checked }))
              }
              className="size-4 accent-primary"
            />
          </div>

          {channelMeta.supportsComments && (
            <>
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div>
                  <div className="text-sm font-medium text-foreground">Comments</div>
                  <div className="text-xs text-muted-foreground">
                    Reply under your posts.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.reply_comments}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, reply_comments: e.target.checked }))
                  }
                  className="size-4 accent-primary"
                />
              </div>

              {form.reply_comments && hasCommentRules && (
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="text-xs font-medium text-foreground">Comment reply rules</div>
                    <div className="text-xs text-muted-foreground">
                      When a comment contains the keyword, Zivofly sends your reply. Each rule
                      needs a keyword and a reply.
                    </div>
                  </div>

                  {commentRules.map((rule, index) => (
                    <div
                      key={index}
                      className="rounded-lg border border-border bg-background p-3 space-y-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          aria-label="Keyword"
                          placeholder="Keyword, e.g. TEST"
                          value={rule.keyword}
                          onChange={(e) => updateRule(index, { keyword: e.target.value })}
                          className="w-40 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                        />
                        <input
                          type="text"
                          aria-label="Reply"
                          placeholder="Reply, e.g. Noted! Check your DMs"
                          value={rule.reply}
                          onChange={(e) => updateRule(index, { reply: e.target.value })}
                          className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label="Remove rule"
                          onClick={() =>
                            setCommentRules((prev) => prev.filter((_, i) => i !== index))
                          }
                          className="rounded-lg p-2 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.send_dm}
                            onChange={(e) => updateRule(index, { send_dm: e.target.checked })}
                            className="size-3.5 accent-primary"
                          />
                          Send as DM
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.reply_publicly}
                            onChange={(e) =>
                              updateRule(index, { reply_publicly: e.target.checked })
                            }
                            className="size-3.5 accent-primary"
                          />
                          Reply under the comment
                        </label>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setCommentRules((prev) => [
                        ...prev,
                        { keyword: '', reply: '', send_dm: true, reply_publicly: false },
                      ])
                    }
                    className="flex items-center gap-1.5 rounded-lg border border-border bg-background hover:bg-accent px-3 py-2 text-xs font-medium text-foreground transition-colors cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    Add rule
                  </button>
                </div>
              )}

              {form.reply_comments && !hasCommentRules && (
                <div className="space-y-1.5 pt-1">
                  <label
                    htmlFor="keywords"
                    className="text-xs font-medium text-foreground"
                  >
                    Only comments containing (optional)
                  </label>
                  <input
                    id="keywords"
                    type="text"
                    placeholder="price, cost, book, location"
                    value={form.comment_keywords}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, comment_keywords: e.target.value }))
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              )}

              {hasMentions && (
                <>
                  <div className="flex items-center justify-between border-b border-border pb-4 pt-1">
                    <div>
                      <div className="text-sm font-medium text-foreground">Mentions</div>
                      <div className="text-xs text-muted-foreground">
                        Reply when someone @mentions you in their post or comment.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.reply_tags}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, reply_tags: e.target.checked }))
                      }
                      className="size-4 accent-primary"
                    />
                  </div>

                  {form.reply_tags && (
                    <div className="space-y-3 pt-1">
                      <div>
                        <div className="text-xs font-medium text-foreground">Mention reply rules</div>
                        <div className="text-xs text-muted-foreground">
                          When this account @mentions you in a post or comment, Zivofly replies publicly
                          there (Instagram doesn't allow DMs for mentions). Each rule needs an account
                          handle and a reply. Every mention shows in Inbox → Comments, so you can also
                          answer by hand.
                        </div>
                      </div>

                      {mentionRules.map((rule, index) => (
                        <div
                          key={index}
                          className="rounded-lg border border-border bg-background p-3"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              aria-label="Account handle"
                              placeholder="Account, e.g. @northstar_home"
                              value={rule.handle}
                              onChange={(e) => updateMentionRule(index, { handle: e.target.value })}
                              className="w-40 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                            />
                            <input
                              type="text"
                              aria-label="Mention reply"
                              placeholder="Reply, e.g. Thanks for the shout-out!"
                              value={rule.reply}
                              onChange={(e) => updateMentionRule(index, { reply: e.target.value })}
                              className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label="Remove mention rule"
                              onClick={() =>
                                setMentionRules((prev) => prev.filter((_, i) => i !== index))
                              }
                              className="rounded-lg p-2 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          setMentionRules((prev) => [...prev, { handle: '', reply: '' }])
                        }
                        className="flex items-center gap-1.5 rounded-lg border border-border bg-background hover:bg-accent px-3 py-2 text-xs font-medium text-foreground transition-colors cursor-pointer"
                      >
                        <Plus className="size-3.5" />
                        Add rule
                      </button>
                    </div>
                  )}

                  <div className="text-xs text-muted-foreground pt-1">
                    Photo tags: Instagram doesn't let apps reply to posts you're tagged in. They are listed
                    in Inbox → Tagged with a link to open them on Instagram.
                  </div>
                </>
              )}

            </>
          )}
        </div>
      )}

      {/* Working Hours */}
      <div className="surface-card space-y-5 p-6">
        <h2 className="text-xl font-medium tracking-tight text-foreground">
          Working hours
        </h2>

        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <div className="text-sm font-medium text-foreground">
              Always available (24/7)
            </div>
            <div className="text-xs text-muted-foreground">
              Agent answers any time of day or night.
            </div>
          </div>
          <input
            type="checkbox"
            checked={form.always_on}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, always_on: e.target.checked }))
            }
            className="size-4 accent-primary"
          />
        </div>

        {!form.always_on && (
          <div className="space-y-4 pt-1">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Active from</label>
                <input
                  type="time"
                  value={form.active_from}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, active_from: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Active to</label>
                <input
                  type="time"
                  value={form.active_to}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, active_to: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-foreground">Active days</label>
              <div className="flex flex-wrap gap-2">
                {dayNames.map((name, idx) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleDay(idx)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        (form.active_days || []).includes(idx)
                          ? 'bg-primary text-primary-foreground'
                          : 'border border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Connection Management (Disconnect / Reconnect / Delete data) */}
      {canManageConnection && (
        <div
          className={`surface-card p-6 space-y-4 ${
            isConnected ? 'border-destructive/25' : ''
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl font-medium tracking-tight text-foreground">
                {channelName} connection
              </h2>
              {isConnected ? (
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Disconnect{' '}
                  <span className="font-medium text-foreground">
                    {connection.handle || connection.display_name}
                  </span>{' '}
                  from Zivofly to stop receiving messages and remove its saved access credentials. Your inbox conversations remain preserved.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground leading-relaxed">
                  This {isWhatsApp ? 'WhatsApp number' : `${channelName} account`} is currently disconnected and no longer receiving messages through Zivofly. Existing conversations remain in your inbox. You can reconnect anytime, or permanently delete all of its data.
                </p>
              )}
            </div>

            {isConnected ? (
              <button
                type="button"
                id={`disconnect-${connection.channel}-btn`}
                onClick={handleOpenDisconnectDialog}
                disabled={isDisconnecting}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors cursor-pointer disabled:opacity-50"
              >
                <Unplug className="size-4" />
                <span>Disconnect {channelName}</span>
              </button>
            ) : (
              <div className="flex shrink-0 flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  id={`reconnect-${connection.channel}-btn`}
                  onClick={() => onNavigate(`/connect/${connection.channel}`)}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer"
                >
                  <RefreshCw className="size-4" />
                  <span>Reconnect {channelName}</span>
                </button>
                <button
                  type="button"
                  id={`delete-${connection.channel}-btn`}
                  onClick={handleOpenDeleteDialog}
                  disabled={isDeleting}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="size-4" />
                  <span>Delete data</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disconnect Confirmation Dialog */}
      {canManageConnection && isDisconnectDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="disconnect-channel-dialog-title"
          onClick={handleCloseDisconnectDialog}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="size-10 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-center justify-center shrink-0">
                  <AlertTriangle className="size-5" />
                </div>
                <div>
                  <h3
                    id="disconnect-channel-dialog-title"
                    className="text-lg font-semibold text-foreground"
                  >
                    Disconnect {channelName}?
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {connection.display_name}
                    {connection.handle && connection.handle !== connection.display_name
                      ? ` · ${connection.handle}`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseDisconnectDialog}
                disabled={isDisconnecting}
                aria-label="Close confirmation dialog"
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-2.5 text-xs sm:text-sm text-muted-foreground">
              <p className="font-medium text-foreground">
                Before you disconnect, please note:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 leading-relaxed">
                <li>
                  The {isWhatsApp ? 'WhatsApp number' : `${channelName} account`} will stop receiving messages through Zivofly.
                </li>
                <li>Its saved access credentials will be removed.</li>
                <li>
                  Existing conversations and messages will remain available in the inbox.
                </li>
                <li>
                  It can be connected again later, or you can permanently delete its data after disconnecting.
                </li>
              </ul>
            </div>

            {disconnectError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex items-start gap-2">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{disconnectError}</p>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                onClick={handleCloseDisconnectDialog}
                disabled={isDisconnecting}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                id={`confirm-disconnect-${connection.channel}-btn`}
                onClick={() => void handleConfirmDisconnect()}
                disabled={isDisconnecting}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
              >
                {isDisconnecting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Disconnecting…</span>
                  </>
                ) : (
                  <>
                    <Unplug className="size-4" />
                    <span>Disconnect {channelName}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Data Confirmation Dialog */}
      {canManageConnection && !isConnected && isDeleteDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-channel-dialog-title"
          onClick={handleCloseDeleteDialog}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="size-10 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-center justify-center shrink-0">
                  <AlertTriangle className="size-5" />
                </div>
                <div>
                  <h3
                    id="delete-channel-dialog-title"
                    className="text-lg font-semibold text-foreground"
                  >
                    Delete all {channelName} data?
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {connection.display_name}
                    {connection.handle && connection.handle !== connection.display_name
                      ? ` · ${connection.handle}`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseDeleteDialog}
                disabled={isDeleting}
                aria-label="Close confirmation dialog"
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 space-y-2.5 text-xs sm:text-sm text-muted-foreground">
              <p className="font-medium text-destructive">
                This cannot be undone. Zivofly will permanently delete:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 leading-relaxed">
                <li>All conversations and messages from this channel{isInstagram || isMessenger ? ', including comments and comment replies' : ''}.</li>
                <li>AI learning records created from these conversations.</li>
                <li>Saved access credentials and this channel&apos;s settings.</li>
              </ul>
              <p className="leading-relaxed">
                You can still connect this account again later as a new channel.
              </p>
            </div>

            {deleteError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex items-start gap-2">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{deleteError}</p>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-border">
              <button
                type="button"
                onClick={handleCloseDeleteDialog}
                disabled={isDeleting}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                id={`confirm-delete-${connection.channel}-btn`}
                onClick={() => void handleConfirmDelete()}
                disabled={isDeleting}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Deleting…</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="size-4" />
                    <span>Delete permanently</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
