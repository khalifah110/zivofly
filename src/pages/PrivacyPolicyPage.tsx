import React, { useEffect } from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import { PublicFooter } from '../components/PublicFooter';

interface PrivacyPolicyPageProps {
  onNavigate: (path: string) => void;
  isAuthenticated?: boolean;
}

export const PrivacyPolicyPage: React.FC<PrivacyPolicyPageProps> = ({
  onNavigate,
  isAuthenticated = false,
}) => {
  // Lets links such as /privacy#meta-data-deletion open at the right section
  useEffect(() => {
    const hash = window.location.hash.replace('#', '');
    if (!hash) return;
    const el = document.getElementById(hash);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <div className="hero-glow min-h-[calc(100vh-4rem)] flex flex-col">
      <div className="mx-auto w-full max-w-4xl px-6 py-12 sm:py-16 flex-1 space-y-8">
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Zivofly Home</span>
          </button>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-semibold text-primary">
              <Shield className="size-3.5" />
              <span>Privacy Policy</span>
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-normal tracking-tight text-foreground">
              Zivofly Privacy Policy
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Effective Date: December 10, 2026 · Applies to Zivofly (
              <span className="font-medium text-foreground">zivofly.app</span>)
            </p>
          </div>
        </div>

        {/* Overview */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">Overview</h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly provides AI-assisted customer conversation automation across messaging and phone channels, along with optional customer-authorized integrations with Google Workspace.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We process account information, business configuration, customer conversations and technical information to provide our services.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We do not sell personal information or customer conversations to data brokers, advertisers or unrelated third parties.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Our AI functionality is designed to provide business-specific assistance. Customer conversation information is not used to train a shared, general-purpose Zivofly AI model or another business&apos;s AI agent.
          </p>
          <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-1.5 text-xs sm:text-sm text-muted-foreground">
            <p>
              <strong className="text-foreground">Legal entity:</strong> Zivofly Hub
            </p>
            <p>
              <strong className="text-foreground">Country of registration:</strong> Nigeria
            </p>
            <p>
              <strong className="text-foreground">Registered business address:</strong>{' '}
              760251, Federal low-cost near zuma Royal, Gombe, Gombe State Nigeria
            </p>
          </div>
        </section>

        {/* 1. Meta Platform Data and Messaging Integrations */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            1. Meta Platform Data and Messaging Integrations
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly supports business-authorized integrations with:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>WhatsApp Business Platform.</li>
            <li>Instagram API (Instagram professional accounts connected through Facebook Login for Business / Instagram Login).</li>
            <li>Facebook Pages (Messenger direct messages and comments on the Page&apos;s posts, through Facebook Login for Business). Personal Facebook profiles are never connected or automated.</li>
          </ul>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            When a business connects one of these services, Zivofly processes information made available through the relevant API and the permissions granted by the business.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            This may include customer messages, business messages, comments on the business&apos;s own posts, conversation history, customer identifiers and usernames, timestamps, delivery information, supported attachments, account identifiers and integration metadata.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We use this information to receive and deliver messages, reply to comments, maintain conversation history, provide customer support automation and operate the AI agents configured by the business. Our use of Meta Platform Data complies with the Meta Platform Terms and Developer Policies, and we use it only to provide the features the connected business has turned on.
          </p>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.1 WhatsApp Business Platform
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly processes WhatsApp Business Platform Data to provide the messaging functionality requested by the connected business.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Our use of this data is subject to the applicable WhatsApp Business terms and restrictions.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              WhatsApp Business Platform Data is not used to train general-purpose AI models or to improve AI models for unrelated businesses.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We do not use WhatsApp Business Platform Data to train or fine-tune any AI model. Zivofly is not a general-purpose AI assistant: the AI agent on a connected WhatsApp number only answers customers about that business, its products, services and support, using the information the business provides.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Disconnecting a WhatsApp number stops new messages and removes its saved access credentials, but it does not delete the number&apos;s conversations and messages. To delete them, disconnect the number first and then click <strong className="text-foreground">Delete data</strong> on the same channel page. The steps are in section 1.8.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.2 Instagram Direct Messages and Comments
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              When a business connects an Instagram professional account, Zivofly may process the following through the Instagram API, depending on the permissions the business grants (such as instagram_business_basic, instagram_business_manage_messages and instagram_business_manage_comments):
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Direct messages sent to and from the business account, with the sender&apos;s Instagram-scoped ID, username, timestamps and supported attachments.</li>
              <li>Comments on the business account&apos;s own posts and reels, with the comment text, commenter ID and username, comment ID, post ID and timestamp.</li>
              <li>Replies the business or its AI agent sends to those messages and comments.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This information is used to show conversations and comments in the Zivofly Inbox, let the business reply manually, and let the business&apos;s AI agent send automatic replies. Comment automation only runs on rules the business sets (for example, keywords) and can send a public reply under the comment and/or a private reply by direct message to the person who commented.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.3 Facebook Page Messenger and Comments
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly automates <strong className="text-foreground">Facebook Pages only</strong>. It never connects to, automates or posts on personal Facebook profiles or accounts. A business connects through Facebook Login for Business. In Facebook&apos;s permission window, the business chooses which of its Pages it wants to automate, and Zivofly connects only the Pages selected there. The person who logs in does so only to authorize the business&apos;s Pages: Zivofly does not read, store or post anything on that person&apos;s personal profile, friends, timeline or personal messages. A business can change its selected Pages at any time by connecting again, or stop automation on a Page by disconnecting it.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly asks for the following permissions for each connected Page and uses each one only for the purpose shown:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li><strong className="text-foreground">pages_show_list:</strong> to list the Pages the business selected, so they can be connected and shown as connected in Zivofly.</li>
              <li><strong className="text-foreground">pages_manage_metadata:</strong> to subscribe each connected Page to Meta webhooks, so Zivofly is told when a customer messages the Page or comments on its posts.</li>
              <li><strong className="text-foreground">pages_messaging:</strong> to receive Messenger messages sent to the Page and send the replies written by the business&apos;s staff or its AI agent.</li>
              <li><strong className="text-foreground">pages_read_engagement:</strong> to read the Page&apos;s own name and posts, so comments are linked to the right post and the AI agent has context about the business.</li>
              <li><strong className="text-foreground">pages_read_user_content:</strong> to read the comments people leave on the Page&apos;s posts, so they appear in the Zivofly Inbox and the business&apos;s comment rules can respond.</li>
              <li><strong className="text-foreground">pages_manage_engagement:</strong> to post replies under those comments, and to delete a reply, or a comment on the Page&apos;s own post, when the business chooses to do so in the Inbox.</li>
              <li><strong className="text-foreground">Business Asset User Profile Access:</strong> to show the name of the customer who messaged or commented on the Page, so staff can see who they are talking to.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Through these permissions, Zivofly may process:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Messenger direct messages sent to and from the business&apos;s Page, with the sender&apos;s Page-scoped ID, name, timestamps and supported attachments.</li>
              <li>Comments on the Page&apos;s own posts, with the comment text, commenter ID and name, comment ID, post ID and timestamp.</li>
              <li>Replies the business or its AI agent sends to those messages and comments.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This information is used only to show conversations and comments in the Zivofly Inbox, let the business reply manually, and let the business&apos;s AI agent send automatic replies based on the business&apos;s settings. Comment automation only runs on rules the business sets (for example, keywords) and can send a public reply under the comment and/or one private reply by Messenger to the person who commented.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly only publishes replies to messages and comments that people sent to the business&apos;s Page. It never creates posts of its own on the Page, never posts on anyone&apos;s personal profile, and does not use the Facebook connection for anything else, such as advertising, changing Page settings or reading other people&apos;s profiles.
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li><strong className="text-foreground">AI replies:</strong> to write an automatic reply, the message or comment text, recent conversation context and the business&apos;s own information are sent to our AI model provider, OpenAI, through its API. OpenAI uses it only to generate the reply and does not use it to train its models (see section 1.5).</li>
              <li><strong className="text-foreground">Disconnecting:</strong> a business can disconnect a Page in Zivofly (Channels &rarr; Facebook &rarr; Disconnect) or remove Zivofly in Facebook (Settings &amp; privacy &rarr; Settings &rarr; Business integrations). This stops all new access and deletes the saved Page access tokens straight away (see section 1.6).</li>
              <li><strong className="text-foreground">Retention:</strong> Facebook data is stored encrypted and kept only while it is needed to provide the service to the connected business, until the business deletes the channel data or its Zivofly account, or we receive a valid deletion request (see section 1.7).</li>
              <li>
                <strong className="text-foreground">Deletion:</strong> a business can delete all data from a Facebook Page at any time by disconnecting the Page and clicking <strong className="text-foreground">Delete data</strong>. The full steps, including deletion by email, are in section 1.8 at{' '}
                <a href="#meta-data-deletion" className="text-primary underline font-medium">
                  zivofly.app/privacy#meta-data-deletion
                </a>
                .
              </li>
            </ul>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.4 The Connected Business&apos;s Own Account Information
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              For both Instagram and Facebook, Zivofly reads the connected business account&apos;s own profile information, such as its name, username, profile picture, biography and its own posts and captions. This is used only to show which account is connected and to give the business&apos;s AI agent context about that business, so it can answer customer questions accurately.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly does not read the profiles, followers or posts of the people who message or comment on the business account. For those people, we only process the information included in the messages and comments they send to the business, as described above.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.5 AI Processing of Meta Platform Data
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              To write automatic replies, the text of the relevant message or comment, recent conversation context and the business&apos;s own information are sent to our AI model provider, OpenAI, through its API. OpenAI processes this information only to generate the reply and does not use data sent through its API to train its models. Meta Platform Data is not used to train shared or general-purpose AI models, and one business&apos;s data is never used for another business&apos;s AI agent.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.6 Authorization and Disconnection
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Businesses authorize Meta integrations through the relevant Meta authorization process.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              The information accessible to Zivofly depends on the service connected, permissions granted and functionality made available by Meta.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              A business may disconnect a Meta integration in Zivofly (Channels &rarr; select the channel &rarr; Disconnect) or remove Zivofly from its Meta account settings. Disconnecting stops all new access and deletes the saved access tokens straight away. Existing conversations stay in the Inbox so the business can reconnect later, until the business deletes them as described in section 1.8.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.7 Storage, Security and Retention
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Meta Platform Data is stored in our database hosted by Supabase. Access tokens are encrypted before they are stored, data is encrypted in transit (HTTPS/TLS) and at rest, and access is limited to the workspace that connected the channel.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We keep Meta Platform Data only while it is needed to provide the service to the connected business. It is deleted when the business deletes the channel data or its Zivofly account, when we receive a valid deletion request, or when it is no longer needed for the service.
            </p>
          </div>

          <div id="meta-data-deletion" className="space-y-3 pt-1 scroll-mt-24">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              1.8 How to Delete Your WhatsApp, Instagram or Facebook Page Data
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You can delete the data Zivofly holds from your WhatsApp number, Instagram account or Facebook Page at any time. Disconnecting alone does not delete it:
            </p>
            <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Sign in to Zivofly and open Channels, then select the WhatsApp, Instagram or Facebook Page channel.</li>
              <li>Click <strong className="text-foreground">Disconnect</strong> and confirm.</li>
              <li>Click <strong className="text-foreground">Delete data</strong> and confirm. This permanently deletes that channel&apos;s conversations, messages, comments, AI learning records, settings and saved access tokens straight away.</li>
            </ol>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You can also remove Zivofly from your Instagram settings (Settings &rarr; Apps and websites) or Facebook settings (Settings &amp; privacy &rarr; Settings &rarr; Business integrations), delete your whole Zivofly account under Account Profile &rarr; Delete Account, or email 
              <a href="mailto:privacy@zivofly.app" className="text-primary underline font-medium">
                privacy@zivofly.app
              </a> 
              from the email linked to your account and ask us to delete your data. We complete email requests within 30 days and confirm by email. If you are a customer who messaged or commented on a business that uses Zivofly, you can also email us and we will work with that business to delete your information.
            </p>
          </div>
        </section>

        {/* 2. Customer Conversations and Business-Specific AI */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            2. Customer Conversations and Business-Specific AI
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly processes customer conversation history to provide conversation management, customer context and AI-assisted business communication.
          </p>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              2.1 Conversations Handled by Humans and AI
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Conversation history is not limited to messages handled by AI agents.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              It may include:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Messages exchanged between customers and human employees.</li>
              <li>Messages exchanged between customers and AI agents.</li>
              <li>Conversations involving both human employees and AI agents.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where enabled, authorized and legally permitted, previous conversations from either source may be used to provide relevant context and improve the performance of the AI agent serving that same business.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              For example, an earlier conversation between a customer and a human employee may contain product information, pricing, delivery details or business policies that help the business&apos;s AI agent answer a later enquiry.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              2.2 Business-Specific Context and Retrieval
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly primarily improves business-specific AI responses by making relevant information from the business&apos;s own authorized conversation history available to its AI agent through isolated conversation context and retrieval systems.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This allows the agent to retrieve relevant information when responding to a customer without requiring the underlying general-purpose AI model to be retrained or have its model weights changed.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Conversation-derived information is kept within the relevant business&apos;s authorized environment. We do not use one business&apos;s private conversation history to improve another business&apos;s AI agent.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              2.3 No Shared General-Purpose Training
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We do not use customer conversation history to train a shared, general-purpose Zivofly AI model.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We do not use one business&apos;s private conversation history to train or improve AI agents belonging to unrelated businesses.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where an external AI provider processes information to generate a response, it does so as part of the requested service and subject to applicable contractual, privacy and platform restrictions. Customer conversation information is not authorized for use by that provider to train its general-purpose models.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              2.4 Special WhatsApp Restrictions
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              WhatsApp Business Platform Data is subject to additional restrictions.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              It may be used for the messaging functionality and business-specific context retrieval permitted by the applicable WhatsApp terms. WhatsApp Business Platform Data is not used to train or fine-tune any AI model.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We do not use WhatsApp Business Platform Data to train shared AI models or improve models for other businesses.
            </p>
          </div>
        </section>

        {/* 3. Telephony, Voice and TikTok Messaging Data */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            3. Telephony, Voice and TikTok Messaging Data
          </h2>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              3.1 Phone Calls and Voice Information
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where a business enables Zivofly phone-call functionality, we may process information necessary to receive, manage and respond to customer calls.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Depending on the voice service and features enabled, this information may include:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Caller and recipient phone numbers.</li>
              <li>Call identifiers and timestamps.</li>
              <li>Call duration and call status.</li>
              <li>Audio transmitted during a call.</li>
              <li>Call recordings, where recording is enabled.</li>
              <li>Transcripts generated from calls, where transcription is enabled.</li>
              <li>AI-generated responses and call summaries.</li>
              <li>Voice configuration and voice profile information where applicable.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Audio recordings and transcripts are processed only where the relevant functionality is enabled and permitted. Businesses are responsible for providing legally required notices and obtaining any required consent before recording or transcribing calls.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where voice profiles or voice-generation features are used, the associated voice information is processed to provide the configured voice functionality. Such information is not sold to data brokers or used for unrelated purposes.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              3.2 TikTok Messaging
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where a business connects an eligible TikTok account and uses supported messaging functionality, Zivofly may process information made available through the authorized TikTok integration.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Depending on the integration, this may include:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Messages exchanged with customers.</li>
              <li>TikTok account identifiers and usernames.</li>
              <li>Message timestamps and related metadata.</li>
              <li>Supported attachments.</li>
              <li>Integration permissions and connection records.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We use this information to manage customer enquiries, maintain relevant conversation context and provide the messaging functionality configured by the business.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Access is limited to the permissions and capabilities made available by TikTok and the authorization granted by the connected business.
            </p>
          </div>
        </section>

        {/* 4. Data Sharing and Service Providers */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            4. Data Sharing and Service Providers
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly does not sell, rent or trade personal information or customer conversations to data brokers, advertisers or unrelated third parties.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We may share or make information available to service providers that help us operate Zivofly, including infrastructure and database hosting providers (Supabase), AI model providers (OpenAI), payment processors, messaging platforms and telephony providers. AI model providers receive only the information needed to generate a reply or process a request and may not use it to train their models.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            These providers process information as necessary to deliver their services to Zivofly and are subject to applicable contractual, confidentiality and data-protection restrictions.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We may also disclose information where required by law, to protect the rights and security of Zivofly and its users, or in connection with a legitimate business transfer.
          </p>
        </section>

        {/* 5. Google API Services Limited Use */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            5. Google API Services Limited Use
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly offers optional integrations with Google Workspace services, including Google Drive, Google Docs, Google Sheets and Google Calendar.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Google user data obtained through Google APIs is used only to provide or improve user-facing features that are visible and requested by the user.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly does not use Google user data to develop, improve or train generalized or public AI or machine-learning models.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Our use and transfer of information received from Google APIs complies with the{' '}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline hover:opacity-85"
            >
              Google API Services User Data Policy
            </a>
            , including its Limited Use requirements.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            The use of raw or derived user data received from Google Workspace APIs will adhere to the Google User Data Policy, including the Limited Use requirements. Zivofly does not sell Google user data, does not use it for advertising, and does not transfer it to third parties except as needed to provide the user-facing features described in this section and in section 8, to comply with applicable law, or as part of a merger or acquisition.
          </p>
        </section>

        {/* 6. How Each Google Workspace Permission Is Used */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            6. How Each Google Workspace Permission Is Used
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly requests only the following Google permissions (scopes), and only when the user chooses to connect the related service:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>
              <strong className="text-foreground">Google Sheets, Google Docs and Google Drive (<span className="font-mono text-[11px] text-foreground">drive.file</span>):</strong> Access only to the individual files the user selects in the Google Picker. Zivofly cannot see or open any other file in the user&apos;s Google Drive. For a selected spreadsheet, the AI agent can read rows (for example product names, prices and stock) and add or update rows (for example a new customer order). For a selected document, Zivofly reads its text so the AI agent can answer customer questions using it. Zivofly does not use separate Sheets or Docs scopes.
            </li>
            <li>
              <strong className="text-foreground">Google Calendar (<span className="font-mono text-[11px] text-foreground">calendar.events</span>):</strong> Used only for appointment booking by the business&apos;s AI agent. Zivofly reads events on the connected calendar to find free and busy times, creates a booking when a customer asks for one, changes the date or time of that booking when the customer asks, and marks a booking as &quot;CANCELLED&quot; (and frees the time) when the customer cancels. Zivofly only uses the calendar the user connects and does not read other people&apos;s calendars.
            </li>
            <li>
              <strong className="text-foreground">Google account email (<span className="font-mono text-[11px] text-foreground">openid</span>, <span className="font-mono text-[11px] text-foreground">email</span>):</strong> Used to show which Google account is connected, to prevent the same account being connected twice, and to disconnect it safely.
            </li>
          </ul>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly uses these permissions only to provide the corresponding user-requested functionality.
          </p>
        </section>

        {/* 7. Individual Resource Selection and Strict Service Separation */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            7. Individual Resource Selection and Strict Service Separation
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Users select the Google resources they want Zivofly to access through the relevant authorization and selection process.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Google Drive, Docs, Sheets and Calendar permissions are managed according to the services and resources authorized by the user.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Selecting a resource for one service does not automatically grant unrestricted access to every resource in another service.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Users can review and manage their connected resources through the available Zivofly integration settings.
          </p>
        </section>

        {/* 8. How Selected Google Resources Are Used by AI Agents */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            8. How Selected Google Resources Are Used by AI Agents
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            When a user authorizes a Google resource, Zivofly may make the permitted information available to the configured AI agent to perform tasks requested by the business.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            For example, an AI agent may retrieve information from an authorized document or spreadsheet to answer a business enquiry or use authorized calendar information to support appointment scheduling.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Google user data is used to provide the requested functionality. It is not used to train generalized or public AI models.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            To write a reply, Zivofly sends only the part of the Google data needed for that reply (for example the matching spreadsheet rows, the relevant document text, or free times from the calendar), together with the customer&apos;s message, to our AI model provider, OpenAI, through the OpenAI API. Zivofly uses no other AI provider and no AI aggregator or gateway for this. OpenAI processes this data only to generate the reply and does not use data sent through its API to train its models. Zivofly never uses Google user data, raw or derived, to train, fine-tune or improve any AI or machine-learning model.
          </p>
        </section>

        {/* 9. How OAuth Access and Refresh Tokens Are Handled */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            9. How OAuth Access and Refresh Tokens Are Handled
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Google OAuth credentials are handled through Zivofly&apos;s server-side integration infrastructure.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            OAuth access and refresh tokens are stored server-side in Supabase and are not stored as long-lived credentials in browser storage.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Short-lived tokens used for Google Picker interactions may be held temporarily in application memory.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly uses encrypted HTTPS/TLS connections when transmitting information between supported application components and external services.
          </p>
        </section>

        {/* 10. Disconnecting Integrations and Revoking Authorization */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            10. Disconnecting Integrations and Revoking Authorization
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Users may disconnect supported integrations through the available Zivofly settings.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            For Google integrations, users may also review and revoke Zivofly&apos;s access through their Google Account permissions page:
          </p>
          <p className="text-xs sm:text-sm leading-relaxed">
            <a
              href="https://myaccount.google.com/permissions"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline hover:opacity-85 break-all"
            >
              https://myaccount.google.com/permissions
            </a>
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Revoking access prevents future API access through the revoked authorization. It does not automatically delete information previously stored in Zivofly.
          </p>
        </section>

        {/* 11. Data Security */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            11. Data Security
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly uses technical and organizational measures designed to protect information against unauthorized access, disclosure, alteration and destruction.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            These measures include access controls, server-side credential handling, encryption of stored access tokens, encryption of data in transit and at rest, and platform security monitoring.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            No method of electronic storage or transmission is completely secure. Zivofly cannot guarantee absolute security.
          </p>
        </section>

        {/* 12. International Data Transfers */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            12. International Data Transfers
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly and its service providers may process information in countries other than the country where the information was originally collected.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Where required, we use appropriate safeguards for international transfers in accordance with applicable data-protection laws.
          </p>
        </section>

        {/* 13. Your Privacy Rights */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            13. Your Privacy Rights
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Depending on applicable law, individuals may have rights to:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>Request access to personal information.</li>
            <li>Request correction of inaccurate information.</li>
            <li>Request deletion of personal information.</li>
            <li>Object to or restrict certain processing.</li>
            <li>Withdraw consent where processing is based on consent.</li>
            <li>Submit a complaint to an applicable data-protection authority.</li>
          </ul>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Requests may be submitted to{' '}
            <a
              href="mailto:privacy@zivofly.app"
              className="text-primary underline font-medium"
            >
              privacy@zivofly.app
            </a>
            .
          </p>
        </section>

        {/* 14. Cookies and Similar Technologies */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            14. Cookies and Similar Technologies
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly may use cookies or similar technologies to maintain sessions, support account functionality, protect the platform and understand application performance.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Users may manage cookies through their browser settings. Disabling certain cookies may affect platform functionality.
          </p>
        </section>

        {/* 15. Children's Privacy */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            15. Children&apos;s Privacy
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly is a business-oriented service and is not designed for children.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We do not knowingly collect personal information directly from children in violation of applicable law. If we become aware that such information has been collected, we will take appropriate steps to address it.
          </p>
        </section>

        {/* 16. Data Deletion and Retention */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            16. Data Deletion and Retention
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly provides account deletion and privacy request mechanisms so businesses and individuals can exercise control over information processed through the platform.
          </p>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              16.1 Account Deletion
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              A signed-in account holder can initiate account deletion through:
            </p>
            <p className="text-xs sm:text-sm font-semibold text-foreground">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/profile')}
                  className="text-primary underline cursor-pointer"
                >
                  Account Profile &rarr; Delete Account
                </button>
              ) : (
                <span>Account Profile &rarr; Delete Account</span>
              )}
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              When account deletion is completed, Zivofly deletes the account&apos;s associated personal information and business data from its active systems, including:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Account and profile information.</li>
              <li>Associated workspace data and membership records.</li>
              <li>Agent configurations and channel configurations.</li>
              <li>Customer conversation history, including conversations handled by humans and AI agents.</li>
              <li>Conversation-derived knowledge and business-specific AI context or learning records.</li>
              <li>Stored integration credentials and authorization records.</li>
              <li>Other personal information associated with the deleted account.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Information is not retained for continued AI learning after deletion has been completed.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Some information may remain temporarily in backups until those backups are overwritten or securely deleted through the applicable retention process. Limited information may also be retained where required by law or necessary for legitimate accounting, security or fraud-prevention purposes. Such retained information is restricted to those purposes.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              16.2 Individual Privacy Requests
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Individuals whose information appears in customer conversations may request access, correction or deletion by contacting:
            </p>
            <p className="text-xs sm:text-sm leading-relaxed">
              <a
                href="mailto:privacy@zivofly.app"
                className="text-primary underline font-medium"
              >
                privacy@zivofly.app
              </a>
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We review and handle valid requests in accordance with applicable privacy laws and our responsibilities to the business using Zivofly.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              16.3 External Platforms
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Deleting a Zivofly account or disconnecting an integration does not automatically delete information independently held by Meta, Google, TikTok or another external service. Requests concerning information held directly by those platforms may also need to be submitted to the relevant provider.
            </p>
          </div>
        </section>

        {/* 17. Account, Billing and Technical Data */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            17. Account, Billing and Technical Data
          </h2>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              17.1 Account and Workspace Information
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              When you create a Zivofly account or join a workspace, we collect information necessary to provide and manage the service. This may include:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Your name and email address.</li>
              <li>Account authentication and login information.</li>
              <li>Business name and workspace details.</li>
              <li>Workspace membership, roles and permissions.</li>
              <li>Agent configurations, instructions, schedules and settings.</li>
              <li>Knowledge text and files uploaded by workspace administrators.</li>
              <li>Integration settings and connection status.</li>
              <li>Account preferences and support communications.</li>
            </ul>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              17.2 Billing and Payment Information
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              When a business purchases a subscription, token package or other paid service, we may process billing and transaction information, including:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Subscription plan and billing status.</li>
              <li>Purchase and transaction identifiers.</li>
              <li>Payment amount, currency and transaction dates.</li>
              <li>Invoice and billing history.</li>
              <li>Payment provider responses and transaction status.</li>
              <li>Relevant records required for accounting, fraud prevention and payment support.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Payments may be handled by external payment processors. Where payment details are collected directly by a payment processor, those details are subject to that provider&apos;s privacy practices. Zivofly does not claim to store complete payment card details unless its payment infrastructure actually receives and stores them.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              17.3 Automatically Collected Technical Information
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              When you access Zivofly, we may automatically collect:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>IP address.</li>
              <li>Browser type and version.</li>
              <li>Device type and operating system.</li>
              <li>Login dates and session information.</li>
              <li>Application usage and interaction records.</li>
              <li>Server logs, diagnostic records and error reports.</li>
              <li>Security events and integration activity.</li>
              <li>Performance and operational information.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              We use this information to maintain the platform, troubleshoot issues, protect accounts, detect abuse and improve service reliability.
            </p>
          </div>
        </section>

        {/* 18. Changes to This Privacy Policy */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            18. Changes to This Privacy Policy
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We may update this Privacy Policy from time to time to reflect changes to our services, technology, legal obligations or data-processing practices.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            When we make changes, we will update the effective date displayed at the beginning of this policy. Where required by law, we will provide additional notice of material changes.
          </p>
        </section>

        {/* 19. Privacy Contact and Legal Entity */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            19. Privacy Contact and Legal Entity
          </h2>
          <div className="space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <p>
              <strong className="text-foreground">Registered legal business name:</strong>{' '}
              Zivofly Hub
            </p>
            <p>
              <strong className="text-foreground">Country of registration:</strong> Nigeria
            </p>
            <p>
              <strong className="text-foreground">Registered business address:</strong>{' '}
              760251, Federal low-cost near zuma Royal, Gombe, Gombe State Nigeria
            </p>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            For privacy questions, data access or deletion requests, contact:
          </p>
          <div className="space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <p>
              <strong className="text-foreground">Privacy:</strong>{' '}
              <a
                href="mailto:privacy@zivofly.app"
                className="text-primary underline font-medium"
              >
                privacy@zivofly.app
              </a>
            </p>
            <p>
              <strong className="text-foreground">Support:</strong>{' '}
              <a
                href="mailto:support@zivofly.app"
                className="text-primary underline font-medium"
              >
                support@zivofly.app
              </a>
            </p>
            <p>
              <strong className="text-foreground">Website:</strong>{' '}
              <a
                href="https://zivofly.app"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline font-medium"
              >
                https://zivofly.app
              </a>
            </p>
            <p>
              <strong className="text-foreground">Privacy Policy:</strong>{' '}
              <a
                href="https://zivofly.app/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline font-medium"
              >
                https://zivofly.app/privacy
              </a>
            </p>
          </div>
          <p className="text-xs sm:text-sm font-semibold text-foreground pt-2 border-t border-border">
            Zivofly — Your conversations. Your business. Your control.
          </p>
        </section>
      </div>

      <PublicFooter onNavigate={onNavigate} />
    </div>
  );
};
