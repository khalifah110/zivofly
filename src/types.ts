export type PlatformType = 'whatsapp' | 'instagram' | 'tiktok' | 'call' | 'messenger';

export interface OwnerWorkspace {
  id: string;
  name: string;
  ownerUserId?: string;
  status?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  businessName: string;
  avatarUrl?: string;
}

export interface AvailabilitySchedule {
  is24x7: boolean;
  timezone: string;
  startHour: string; // "09:00"
  endHour: string;   // "18:00"
  activeDays: number[]; // [1,2,3,4,5] (Monday to Friday)
}

export interface PlatformConfig {
  // Instagram specific
  instagram?: {
    connected: boolean;
    igUsername?: string;
    igName?: string;
    profileBio?: string;
    followerCount?: number;
    replyDMs: boolean;
    replyComments: boolean;
    replyTags: boolean;
    commentKeywords: string[]; // e.g. ["price", "cost", "link", "buy", "info"]
    tagAllowedAccounts: string[]; // e.g. ["all", "@vip_partner"]
    trainedOnBioAndPosts: boolean;
  };
  // TikTok specific
  tiktok?: {
    connected: boolean;
    username?: string;
    replyDMs: boolean;
    replyComments: boolean;
    trainedOnBioAndPosts?: boolean;
  };
  // WhatsApp specific
  whatsapp?: {
    connected: boolean;
    phoneNumber?: string;
    businessName?: string;
    wabaId?: string;
    webhookVerified: boolean;
  };
  // Messenger specific
  messenger?: {
    connected: boolean;
    pageName?: string;
    pageId?: string;
    replyDMs: boolean;
    trainedOnPageData: boolean;
  };
  // Call specific
  call?: {
    connected: boolean;
    phoneNumber?: string;
    voiceName: 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
    greetingMessage: string;
    speechSpeed: number; // 1.0
    transferNumber?: string;
  };
}

export type KnowledgeSourceType =
  | 'file'
  | 'text'
  | 'website'
  | 'faq'
  | 'meta_bio'
  | 'meta_post'
  | 'conversation'
  | 'google_doc'
  | 'other';

export type KnowledgeDocumentStatus =
  | 'queued'
  | 'processing'
  | 'ready'
  | 'failed'
  | 'deleted';

export interface KnowledgeDocument {
  id: string;
  workspaceId?: string;
  agentId?: string;
  name: string;
  type: 'pdf' | 'text' | 'faq' | 'social_bio';
  sourceType?: KnowledgeSourceType;
  content: string;
  mimeType?: string;
  fileSizeBytes?: number;
  chunkCount: number;
  status?: KnowledgeDocumentStatus;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt?: string;
  fileSize?: string;
  sourceUrl?: string | null;
  sourceModifiedTime?: string | null;
  metadata?: Record<string, any> | null;
}

export interface GoogleDocSyncOutcome {
  success: boolean;
  isReady: boolean;
  action: 'sync_google_doc';
  workspaceId: string;
  connectionId: string;
  resourceId: string;
  agentId: string;
  document: KnowledgeDocument | null;
  documentId: string | null;
  status: KnowledgeDocumentStatus | null;
  sourceModifiedTime: string | null;
  chunksCreated: number | null;
  error: string | null;
  stage: string | null;
  reconnectRequired: boolean;
}

export interface GoogleSheetColumn {
  name: string;
  type: 'text' | 'number' | 'currency' | 'date' | 'boolean' | 'email' | 'status';
  description?: string;
  isLookupKey?: boolean;
  required?: boolean;
  primaryKey?: boolean;
}

export type GoogleSheetRow = Record<string, any>;

export type GoogleWorkspaceServiceIdentifier =
  | 'google_drive'
  | 'google_docs'
  | 'google_sheets_service'
  | 'google_calendar';

export type GoogleResourceServiceKey =
  | 'google_drive'
  | 'google_docs'
  | 'google_sheets_service';

export type GoogleWorkspaceIntegrationStatus =
  | 'connected'
  | 'expired'
  | 'error'
  | 'disconnected';

export interface GoogleSheetToolConfig {
  enabled: boolean;
  spreadsheetId?: string;
  sheetId?: string;
  spreadsheetUrl?: string;
  sheetUrl?: string;
  sheetName: string;
  purpose?: 'lookup' | 'read_write' | 'leads_capture' | 'custom';
  description?: string;
  autoLookupOnUserQuery?: boolean;
  allowAgentToAppendRows?: boolean;
  syncIntervalMinutes?: number;
  columns: GoogleSheetColumn[];
  sampleData?: GoogleSheetRow[];
  sampleRows?: GoogleSheetRow[];
  accountEmail?: string;
  connectionId?: string;
  lastError?: string | null;
  connectedAt?: string;
  lastSyncedAt?: string;
  status?: 'connected' | 'disconnected' | 'syncing' | 'expired' | 'error';
  selectedResourceIds?: string[];
}

export interface GoogleWorkspaceAppConfig {
  enabled: boolean;
  status: GoogleWorkspaceIntegrationStatus;
  accountEmail?: string;
  connectionId?: string;
  lastError?: string | null;
  connectedAt?: string;
  lastSyncedAt?: string;
  selectedResourceIds?: string[];
}

export interface GoogleAuthorizedResource {
  id: string;
  workspace_id: string;
  connection_id: string;
  service?: GoogleResourceServiceKey;
  google_file_id: string;
  name: string;
  mime_type: string;
  resource_type: string;
  web_view_link: string | null;
  icon_link?: string | null;
  status: 'active' | 'revoked' | 'removed' | string;
  selected_at: string | null;
  created_at: string;
  updated_at?: string;
}

export interface GoogleSelectedResourcesResult {
  workspaceId: string;
  connectionId: string;
  service?: GoogleResourceServiceKey;
  resources: GoogleAuthorizedResource[];
  selectedCount: number;
  activeCount: number;
  selectionRequired: boolean;
}

export interface GooglePickerTokenPayload {
  accessToken: string;
  expiresAt?: string | null;
  expiresIn?: number | null;
  apiKey?: string | null;
  clientId?: string | null;
  appId?: string | null;
  accountEmail?: string | null;
  scope?: string | null;
  connectionId?: string | null;
}

export type GoogleSheetsToolKey =
  | 'sheets.read'
  | 'sheets.lookup'
  | 'sheets.append_row'
  | 'sheets.update_row';

export interface GoogleSpreadsheetTab {
  sheet_id: number;
  title: string;
  index: number;
  hidden: boolean;
}

export interface ListSpreadsheetTabsResult {
  success: true;
  spreadsheet_id: string;
  spreadsheet_title: string;
  resource_id: string;
  tabs: GoogleSpreadsheetTab[];
}

export interface AgentSheetTabsResult {
  success: true;
  workspace_id: string;
  agent_id: string;
  connection_id: string;
  resource_id: string;
  spreadsheet_id: string | null;
  spreadsheet_title: string | null;
  selected_sheet_ids: number[];
  selected_tabs?: GoogleSpreadsheetTab[];
  enabled?: boolean;
  tool_keys?: string[];
}

export type GoogleSheetTabErrorCategory =
  | 'expired_google_auth'
  | 'inaccessible_spreadsheet'
  | 'deleted_tab'
  | 'session_expired'
  | 'save_failure'
  | 'load_failure';

export interface ClassifiedGoogleSheetTabError {
  category: GoogleSheetTabErrorCategory;
  title: string;
  message: string;
  reconnectRequired: boolean;
  shouldRefreshTabs: boolean;
}

export interface GoogleWorkspaceConfig {
  drive?: GoogleWorkspaceAppConfig;
  docs?: GoogleWorkspaceAppConfig;
  sheets?: GoogleSheetToolConfig;
  calendar?: GoogleWorkspaceAppConfig;
}

export interface Microsoft365AppConfig {
  enabled: boolean;
  status: 'connected' | 'disconnected';
  accountEmail?: string;
  connectedAt?: string;
  lastSyncedAt?: string;
}

export interface Microsoft365Config {
  excel?: Microsoft365AppConfig;
  outlook?: Microsoft365AppConfig;
  word?: Microsoft365AppConfig;
  sharepoint?: Microsoft365AppConfig;
}

export interface SalesforceAppConfig {
  enabled: boolean;
  status: 'connected' | 'disconnected';
  accountEmail?: string;
  connectedAt?: string;
  lastSyncedAt?: string;
}

export interface SalesforceConfig {
  salesAndServiceCloud?: SalesforceAppConfig;
  marketingCloud?: SalesforceAppConfig;
  salesCloud?: SalesforceAppConfig;
  serviceCloud?: SalesforceAppConfig;
  contacts?: SalesforceAppConfig;
}

export interface HubSpotAppConfig {
  enabled: boolean;
  status: 'connected' | 'disconnected';
  accountEmail?: string;
  connectedAt?: string;
  lastSyncedAt?: string;
  portalId?: string;
}

export interface HubSpotConfig {
  enabled?: boolean;
  status?: 'connected' | 'disconnected';
  accountEmail?: string;
  connectedAt?: string;
  lastSyncedAt?: string;
  portalId?: string;
  contacts?: HubSpotAppConfig;
  deals?: HubSpotAppConfig;
  serviceHub?: HubSpotAppConfig;
  marketingForms?: HubSpotAppConfig;
}

export interface AgentToolsConfig {
  googleSheet?: GoogleSheetToolConfig;
  googleWorkspace?: GoogleWorkspaceConfig;
  microsoft365?: Microsoft365Config;
  salesforce?: SalesforceConfig;
  hubspot?: HubSpotConfig;
  notifications?: NotificationsConfig;
}

export type NotificationChannelType = 'whatsapp' | 'sms' | 'email' | 'app_notifications';

export interface WhatsAppNotificationDetails {
  phoneNumber: string;
  countryCode?: string;
  recipientName?: string;
}

export interface SmsNotificationDetails {
  phoneNumber: string;
}

export interface EmailNotificationDetails {
  emailAddress: string;
}

export interface AppNotificationDetails {
  target?: string;
  soundAlerts?: boolean;
}

export interface NotificationsConfig {
  channels: NotificationChannelType[];
  details: {
    whatsapp?: WhatsAppNotificationDetails;
    sms?: SmsNotificationDetails;
    email?: EmailNotificationDetails;
    app_notifications?: AppNotificationDetails;
  };
}

export type NotificationCategory =
  | 'communication_channels'
  | 'business_activities'
  | 'agent_activities';

export type WorkspaceNotificationEventType =
  | 'whatsapp_message'
  | 'instagram_message'
  | 'facebook_message'
  | 'tiktok_activity'
  | 'new_sale'
  | 'new_booking'
  | 'customer_inquiry'
  | 'human_assistance'
  | 'agent_paused'
  | 'agent_resumed'
  | 'agent_error';

export interface PushNotificationMetadata {
  pushChannelId: string;
  priority: 'high' | 'normal';
  deepLinkUrl?: string;
  collapseKey?: string;
}

export interface WorkspaceNotification {
  id: string;
  workspaceId: string;
  agentId?: string;
  category: NotificationCategory;
  eventType: WorkspaceNotificationEventType;
  channelOrEventLabel: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  targetRoute?: string;
  pushMetadata?: PushNotificationMetadata;
}

export interface WhatItRepliesToConfig {
  replyDMs: boolean;
  replyComments: boolean;
  commentKeywords: string;
  replyTags: boolean;
  tagAllowedAccounts: string;
}

export type HumanHandoffWaitingTime =
  | '5m'
  | '10m'
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | 'never';

export interface HumanHandoffConfig {
  enabled: boolean;
  waitingTime: HumanHandoffWaitingTime;
  holdingMessage: string;
}

export interface CustomVoiceConfig {
  enabled: boolean;
  authorized: boolean;
  voiceName?: string;
  audioUrl?: string; // base64 data URL or audio link
  fileName?: string;
  fileSize?: string;
  duration?: number;
  sourceType?: 'recorded' | 'uploaded';
  updatedAt?: string;
}

export interface Agent {
  id: string;
  userId: string;
  workspaceId?: string;
  name: string;
  description: string;
  platforms: PlatformType[];
  roleAndDuties: string;
  openingLine?: string;
  tone?: string;
  customVoice?: CustomVoiceConfig;
  humanHandoff?: HumanHandoffConfig;
  status: 'active' | 'paused' | 'draft';
  manualPauseWarningShown?: boolean;
  platformConfig: PlatformConfig;
  whatItRepliesTo?: WhatItRepliesToConfig;
  availability: AvailabilitySchedule;
  knowledgeDocs: KnowledgeDocument[];
  tools?: AgentToolsConfig;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sender: 'customer' | 'agent' | 'human';
  text: string;
  timestamp: string;
  mediaType?: 'text' | 'image' | 'audio';
  mediaUrl?: string;
  mediaDescription?: string; // transcription for audio or image summary
  referencedMessageIds?: string[]; // IDs of messages referenced (for consecutive queries)
  rating?: number; // 1 to 5
  feedback?: string;
  feedbackTags?: string[];
  feedbackId?: string;
  feedbackCreatedAt?: string;
  /** The customer unsent (deleted) this message on Instagram/Messenger */
  unsent?: boolean;
  /** Instagram comment details (customer comment on a post) */
  comment?: {
    commentId?: string;
    postPermalink?: string;
    postThumbnailUrl?: string;
    /** Someone @mentioned the business (on their own post or comment), not a comment on your post */
    isMention?: boolean;
    /** Mention in a comment, or in a post caption */
    mentionKind?: 'comment' | 'caption';
    /** Hidden on Instagram (only the commenter and their followers still see it) */
    hidden?: boolean;
  };
  /** How a reply to a comment was delivered */
  replyKind?: 'public' | 'dm' | 'both';
  /** The comment this reply answers (comment conversations) */
  replyToCommentId?: string;
  /** Deleted from Instagram/Facebook (a public reply, or the customer's comment) */
  publicReplyDeleted?: boolean;
}

export type ConversationStatus =
  | 'agent_active'
  | 'human_needed'
  | 'human_takeover'
  | 'resolved';

export interface Conversation {
  id: string;
  agentId: string;
  agentName?: string;
  userId: string;
  platform: PlatformType;
  customerName: string;
  customerHandle: string;
  customerAvatar?: string;
  lastMessageText: string;
  lastMessageTime: string;
  unread: boolean;
  status: ConversationStatus;
  handoffReason?: string;
  rating?: number; // 1 to 5 stars
  feedbackComment?: string;
  feedbackTags?: string[];
  feedbackId?: string;
  messages: ChatMessage[];
  missedMessagesCountWhilePaused?: number;
  /** Where the conversation happens: 'dm' chat, or 'comment' on a post */
  surface?: 'dm' | 'comment' | 'tag' | 'call' | 'other';
}

/** Instagram comment automation rule: when a comment contains `keyword`, reply with `reply`. */
export interface CommentReplyRule {
  keyword: string;
  reply: string;
  send_dm: boolean;
  reply_publicly: boolean;
}

/** Instagram @mention rule: when the account `handle` @mentions you, post `reply` publicly. */
export interface MentionReplyRule {
  /** Instagram username of the account that mentions you, without the @ */
  handle: string;
  reply: string;
}

export interface ChannelConnection {
  id: string;
  user_id: string;
  workspace_id?: string;
  agent_id: string | null;
  channel: PlatformType;
  display_name: string;
  handle: string;
  status: 'connected' | 'disconnected';
  waba_id?: string | null;
  phone_number_id?: string | null;
  phone_number?: string | null;
  reply_dms: boolean;
  reply_comments: boolean;
  reply_tags: boolean;
  comment_keywords: string[];
  comment_rules?: CommentReplyRule[];
  /** Instagram @mention reply rules (public replies only), stored in settings.mention_rules */
  mention_rules?: MentionReplyRule[];
  tag_accounts: string[];
  always_on: boolean;
  active_from: string;
  active_to: string;
  active_days: number[];
  timezone: string;
  created_at: string;
  agents?: { name: string };
}

export interface WhatsAppConnectParams {
  code: string;
  workspaceId: string;
  agentId: string | null;
  wabaId: string;
  phoneNumberId: string;
  phoneNumber?: string;
  displayName?: string;
  pin: string;
}

export interface WhatsAppConnectResult {
  success: true;
  connection: ChannelConnection;
  displayName: string;
  phoneNumber: string;
  wabaId?: string | null;
  phoneNumberId?: string | null;
}

export interface WhatsAppDisconnectParams {
  connectionId: string;
  workspaceId?: string | null;
}

export interface WhatsAppDisconnectResult {
  success: true;
  connection?: ChannelConnection;
  message?: string;
}

export interface WebhookEventPayload {
  id: string;
  platform: PlatformType;
  eventType: 'messages' | 'comments' | 'tags' | 'incoming_call';
  senderId: string;
  senderName: string;
  messages: Array<{
    text: string;
    mediaType?: 'text' | 'image' | 'audio';
    mediaBase64?: string;
  }>;
  keywordMatched?: string;
}


