import React from 'react';
import { ArrowLeft, FileText } from 'lucide-react';
import { PublicFooter } from '../components/PublicFooter';

interface TermsOfServicePageProps {
  onNavigate: (path: string) => void;
  isAuthenticated?: boolean;
}

export const TermsOfServicePage: React.FC<TermsOfServicePageProps> = ({
  onNavigate,
  isAuthenticated = false,
}) => {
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
              <FileText className="size-3.5" />
              <span>Terms of Service</span>
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-normal tracking-tight text-foreground">
              Zivofly Terms of Service
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Effective Date: December 20, 2026 · Applies to Zivofly (
              <span className="font-medium text-foreground">zivofly.app</span>)
            </p>
          </div>
        </div>

        {/* 1. Scope of Service */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            1. Scope of Service
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly provides software tools that enable businesses to configure and manage AI-powered customer conversation agents across supported communication channels.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Depending on the features available and integrations enabled, Zivofly may provide:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>AI-assisted customer communication through WhatsApp, Instagram, Facebook Messenger and TikTok.</li>
            <li>Phone-call and voice communication functionality.</li>
            <li>Customer inbox management and human-agent handoffs.</li>
            <li>Business-specific knowledge and conversation context for AI agents.</li>
            <li>Agent configuration, instructions, schedules and automation workflows.</li>
            <li>Optional integrations with Google Workspace, including Google Drive, Google Docs, Google Sheets and Google Calendar.</li>
            <li>Usage, workspace and subscription management tools.</li>
          </ul>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            The availability of individual features depends on the subscription plan, supported integrations, permissions granted and third-party platform capabilities.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            By creating an account, joining a workspace or using Zivofly, you agree to these Terms of Service and acknowledge that your use of the platform is also governed by our{' '}
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="text-primary underline cursor-pointer font-medium"
            >
              Privacy Policy
            </button>
            .
          </p>
        </section>

        {/* 2. Account and Workspace Responsibilities */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            2. Account and Workspace Responsibilities
          </h2>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              2.1 Account Information
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You agree to provide accurate and current information when creating or managing your Zivofly account.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You are responsible for:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Maintaining the confidentiality of your login credentials.</li>
              <li>Keeping your account information accurate and updated.</li>
              <li>Securing access to your workspace.</li>
              <li>Managing workspace members, roles and permissions.</li>
              <li>
                Promptly notifying Zivofly through its{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/support')}
                  className="text-primary underline cursor-pointer font-medium"
                >
                  Support page
                </button>{' '}
                if you suspect unauthorized access or suspicious activity.
              </li>
            </ul>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              2.2 Workspace Administration
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Workspace owners and administrators are responsible for the activities and configurations within their workspaces.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This includes:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>AI agent instructions, prompts and configurations.</li>
              <li>Knowledge sources, uploaded files and connected resources.</li>
              <li>Communication channels and integration permissions.</li>
              <li>Automated schedules, workflows and business rules.</li>
              <li>Human handoff settings and access permissions.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You are responsible for ensuring that your employees and other authorized workspace users comply with these Terms.
            </p>
          </div>
        </section>

        {/* 3. Connected Channels and Third-Party Integrations */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            3. Connected Channels and Third-Party Integrations
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly allows businesses to connect supported third-party platforms and services.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            These may include:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>WhatsApp Business Platform.</li>
            <li>Instagram Messaging API.</li>
            <li>Facebook Messenger Platform.</li>
            <li>TikTok integrations.</li>
            <li>Phone and telephony providers.</li>
            <li>Google Drive.</li>
            <li>Google Docs.</li>
            <li>Google Sheets.</li>
            <li>Google Calendar.</li>
          </ul>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              3.1 Authorization and Permission
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              When connecting an external account or service, you represent that:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>You own the account or have the necessary authority to connect it.</li>
              <li>You have the necessary rights and permissions to provide Zivofly access to the connected account and relevant information.</li>
              <li>You are authorized to use the customer conversations, documents, files and other resources made available through the integration.</li>
              <li>You will comply with the applicable terms, policies and requirements of the third-party provider.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You remain responsible for reviewing the permissions granted to Zivofly and the resources made available to your workspace.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              3.2 Google Workspace Integrations
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              When connecting Google Workspace services, you are responsible for selecting and authorizing the specific resources you want Zivofly to access.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You must review the documents, spreadsheets, Drive files and calendar permissions assigned to your workspace agents before enabling automation.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Access to Google resources is limited by the permissions granted and the resources authorized through the relevant integration.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Your use of Google Workspace integrations is also subject to Google&apos;s applicable terms and policies, including the Google API Services User Data Policy.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              If you connect Google Calendar and enable booking for an AI agent, the agent may check free times and create, move or cancel appointments in the connected calendar when a customer asks it to. You are responsible for reviewing these bookings and for the appointments offered to your customers.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              3.3 Third-Party Platform Requirements
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Your use of WhatsApp, Instagram, Facebook Messenger, TikTok, Google Workspace and telephony services through Zivofly remains subject to the applicable terms, policies, technical restrictions and messaging requirements of those providers.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You agree not to use Zivofly to bypass platform restrictions, circumvent API limitations or violate third-party policies.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly does not control third-party platform availability, API changes, account restrictions or service interruptions. We cannot guarantee uninterrupted access to external integrations.
            </p>
          </div>
        </section>

        {/* 4. Customer Conversations, Data and Business Responsibilities */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            4. Customer Conversations, Data and Business Responsibilities
          </h2>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              4.1 Responsibility for Customer Information
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You are responsible for the customer information and business data that you connect, upload, submit or otherwise make available through Zivofly.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You must have the necessary legal rights, permissions and lawful basis to collect, use and process that information through the platform.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This includes customer conversations handled by:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Your human employees.</li>
              <li>Your configured AI agents.</li>
              <li>A combination of human employees and AI agents.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You are responsible for ensuring that your use of customer information complies with applicable privacy and data-protection laws.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              4.2 Customer Notices and Consent
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where required by applicable law, you must provide customers with appropriate privacy notices and obtain necessary consent before collecting or processing their information.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This includes providing appropriate notices and obtaining any required consent for:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>AI-assisted customer communication.</li>
              <li>Phone-call recording.</li>
              <li>Call transcription.</li>
              <li>Voice processing.</li>
              <li>Automated messaging and follow-up communications.</li>
              <li>Other activities requiring customer notice or consent.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You are responsible for determining which notices and consents are required for your business and the jurisdictions in which you operate.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              4.3 Business-Specific AI Context
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly may make relevant information from your authorized business conversation history available to your configured AI agents through business-specific context and retrieval systems.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              This may include relevant information from conversations previously handled by your human employees or AI agents.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Such information is used to help the AI agent serving your business respond with relevant business context.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Your business-specific conversation information is kept separate from the private conversation information of other businesses. You do not receive ownership or access rights to another business&apos;s private information through Zivofly.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly does not use one business&apos;s private conversation history to improve another business&apos;s AI agent.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              4.4 AI Model and Platform Restrictions
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly&apos;s use of conversation information is subject to the{' '}
              <button
                type="button"
                onClick={() => onNavigate('/privacy')}
                className="text-primary underline cursor-pointer font-medium"
              >
                Privacy Policy
              </button>{' '}
              and the applicable restrictions of connected platforms.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              In particular, WhatsApp Business Platform Data is subject to Meta&apos;s applicable terms and restrictions. You agree that such data must not be used through Zivofly to train shared general-purpose AI models or improve AI models for unrelated businesses.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly does not use customer conversation information, or information from connected services such as Google Workspace, to train or fine-tune any AI model. Any use of conversation information for business-specific AI context must comply with the applicable platform requirements.
            </p>
          </div>
        </section>

        {/* 5. Acceptable Use and AI Agent Supervision */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            5. Acceptable Use and AI Agent Supervision
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            You agree to use Zivofly only for lawful business purposes.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            You must not use the platform to:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>Send unlawful, deceptive or unsolicited spam.</li>
            <li>Harass, threaten or mislead customers.</li>
            <li>Impersonate individuals or organizations without authorization.</li>
            <li>Infringe intellectual property, privacy or other legal rights.</li>
            <li>Distribute malware, malicious links or harmful content.</li>
            <li>Bypass third-party API limits, messaging restrictions or security controls.</li>
            <li>Use the platform for fraudulent, deceptive or unlawful activities.</li>
            <li>Process information in violation of applicable laws or third-party platform policies.</li>
            <li>Interfere with the security, availability or proper operation of Zivofly.</li>
          </ul>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              5.1 AI Agent Configuration and Supervision
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              AI-generated responses depend on the instructions, knowledge sources, business rules and configurations provided by the business.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You are responsible for:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>Testing AI agents before enabling live customer communication.</li>
              <li>Ensuring that instructions and knowledge sources are accurate and appropriate.</li>
              <li>Configuring suitable working hours and human handoff procedures.</li>
              <li>Monitoring automated customer interactions.</li>
              <li>Reviewing important AI-generated communications where appropriate.</li>
              <li>Correcting inaccurate, outdated or misleading business information supplied to your agents.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You remain responsible for the business communications sent through your workspace, including communications generated or delivered by your configured AI agents.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              5.2 Limitations of AI Responses
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              AI-generated responses may be inaccurate, incomplete, outdated or inappropriate for a particular situation.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly does not guarantee that AI agents will always understand customer requests correctly or produce accurate responses.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You must not rely solely on automated AI responses for emergency, medical, legal, financial or life-safety decisions.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where a customer request requires human judgment, professional expertise or sensitive handling, you should configure appropriate human review or handoff procedures.
            </p>
          </div>
        </section>

        {/* 6. Billing, Subscriptions and Usage */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            6. Billing, Subscriptions and Usage
          </h2>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              6.1 Paid Services
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Certain Zivofly features, subscription plans, automated actions or usage levels may require payment.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Applicable prices, subscription details, token allowances, usage limits and billing conditions are displayed within the application or at the point of purchase.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              By purchasing a paid service, you agree to the applicable pricing and billing terms presented during the purchase process.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              6.2 Usage and Tokens
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Certain automated actions or platform activities may consume workspace tokens or other usage allowances.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Your available usage, consumption and applicable limits may depend on your subscription plan and the features you use.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You are responsible for monitoring your workspace usage and ensuring that your subscription or available balance is sufficient for your intended activities.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Tokens are bought in advance as prepaid credit packages. Each package has a fixed price in US dollars. Where you pay in Nigerian naira, the naira price is based on the current exchange rate and may change when the exchange rate changes. Tokens you have already bought keep their value and are not affected by later price or exchange-rate changes.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Payments are currently processed by Paystack. Your card or bank details are handled by Paystack and are not stored by Zivofly.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              6.3 Payment Processing
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Payments may be processed by third-party payment providers.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where an external payment provider handles your payment information, its own terms and privacy practices apply to that processing.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You agree to provide accurate billing information and authorize applicable charges associated with the services you purchase.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              6.4 Subscription Changes and Cancellation
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Available subscription management and cancellation options are provided through the applicable billing interface or support channels.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Any applicable renewal, cancellation, refund and payment conditions will be communicated through the relevant subscription or purchase process.
            </p>
          </div>
        </section>

        {/* 7. Intellectual Property and Platform Ownership */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            7. Intellectual Property and Platform Ownership
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly and its associated software, platform design, branding, features, interfaces and underlying technology remain the property of Zivofly or its respective licensors.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            These Terms do not transfer ownership of Zivofly&apos;s software, trademarks, technology or other intellectual property to you.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            You retain the rights you hold in your business information, customer data, uploaded materials and other content that you provide to the platform.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            You grant Zivofly the limited rights necessary to host, process, transmit and use that content to provide the services you request, operate the platform and perform the functions described in our{' '}
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="text-primary underline cursor-pointer font-medium"
            >
              Privacy Policy
            </button>
            .
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            You are responsible for ensuring that you have the necessary rights to upload and use any content, documents, recordings or other materials submitted through your workspace.
          </p>
        </section>

        {/* 8. Service Availability and Changes */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            8. Service Availability and Changes
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly works to maintain the availability and reliability of its services.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            However, we do not guarantee uninterrupted, error-free or continuous access.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Service availability may be affected by:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>Scheduled maintenance.</li>
            <li>Technical failures or security incidents.</li>
            <li>Third-party platform outages or API changes.</li>
            <li>Telecommunications and internet service interruptions.</li>
            <li>Infrastructure or service-provider limitations.</li>
            <li>Circumstances beyond our reasonable control.</li>
          </ul>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            We may modify, improve, suspend or discontinue features where reasonably necessary for operational, technical, security, legal or business reasons.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Where appropriate, we will provide notice of material changes affecting the services.
          </p>
        </section>

        {/* 9. Suspension and Termination */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            9. Suspension and Termination
          </h2>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              9.1 Termination by You
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You may stop using Zivofly and request account deletion through:
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/profile')}
                  className="text-primary underline cursor-pointer font-medium"
                >
                  Account Profile → Delete Account
                </button>
              ) : (
                <strong className="text-foreground">Account Profile → Delete Account</strong>
              )}
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              You may also disconnect supported third-party integrations through the available settings or revoke authorization through the relevant external provider.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Account deletion and information retention are handled in accordance with our{' '}
              <button
                type="button"
                onClick={() => onNavigate('/privacy')}
                className="text-primary underline cursor-pointer font-medium"
              >
                Privacy Policy
              </button>
              .
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              9.2 Suspension or Termination by Zivofly
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Zivofly may suspend, restrict or terminate access to an account or workspace where:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              <li>These Terms are violated.</li>
              <li>The platform is used for unlawful or prohibited activities.</li>
              <li>Third-party platform policies or API restrictions are violated.</li>
              <li>An account presents a security, fraud or operational risk.</li>
              <li>Required payments remain unpaid.</li>
              <li>Continued access could expose Zivofly, its users or third parties to legal or security risks.</li>
            </ul>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Where reasonably possible, we may provide notice and an opportunity to address the issue before restricting access. Immediate action may be necessary where security, legal or operational risks require it.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <h3 className="text-sm sm:text-base font-semibold text-foreground">
              9.3 Effect of Termination
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Following account termination or deletion, access to the relevant workspace and services may be disabled.
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Information associated with the account is handled according to the data deletion and retention provisions of our{' '}
              <button
                type="button"
                onClick={() => onNavigate('/privacy')}
                className="text-primary underline cursor-pointer font-medium"
              >
                Privacy Policy
              </button>
              .
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Termination does not automatically delete information independently held by Meta, Google, TikTok, telephony providers or other external services.
            </p>
          </div>
        </section>

        {/* 10. Privacy and Data Protection */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            10. Privacy and Data Protection
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Your use of Zivofly is also governed by our Privacy Policy:
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="text-primary underline cursor-pointer font-medium"
            >
              https://zivofly.app/privacy
            </button>
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            The Privacy Policy explains the categories of information Zivofly processes, how information is used and shared, how integrations operate, how business-specific AI context is handled and how individuals may exercise their privacy rights.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            You agree to use Zivofly in a manner consistent with the Privacy Policy and applicable data-protection laws.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            If you connect customer information or third-party resources to Zivofly, you remain responsible for ensuring that you have the necessary authority and lawful basis to do so.
          </p>
        </section>

        {/* 11. Limitation of Liability */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            11. Limitation of Liability
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            To the extent permitted by applicable law, Zivofly is not responsible for:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
            <li>Inaccurate or misleading information supplied by users or workspace administrators.</li>
            <li>Business decisions made solely on the basis of AI-generated responses.</li>
            <li>Customer communications configured or approved by a business.</li>
            <li>Interruptions or failures caused by third-party services.</li>
            <li>Unauthorized access resulting from a user&apos;s failure to secure account credentials.</li>
            <li>Losses arising from a business&apos;s failure to comply with applicable laws or third-party platform requirements.</li>
          </ul>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Nothing in these Terms excludes or limits liability where such exclusion or limitation is prohibited by applicable law.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            To the extent permitted by applicable law, Zivofly will not be liable for indirect, incidental, special or consequential losses arising from the use of, or inability to use, the platform.
          </p>
        </section>

        {/* 12. Governing Law and Disputes */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            12. Governing Law and Disputes
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            These Terms are subject to the laws of Nigeria, without regard to conflict-of-law principles.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Any dispute arising from or relating to these Terms or the use of Zivofly will be handled by the competent courts of Nigeria, unless applicable law requires otherwise.
          </p>
        </section>

        {/* 13. Changes to These Terms */}
        <section className="surface-card p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            13. Changes to These Terms
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Zivofly may update these Terms of Service to reflect changes in its services, technology, legal requirements or business operations.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            When changes are made, the updated version and effective date will be published on the Zivofly website.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Your continued use of Zivofly after updated Terms become effective constitutes acceptance of the revised Terms, to the extent permitted by applicable law.
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            If you do not agree with an updated version, you should stop using the affected services.
          </p>
        </section>

        {/* 14. Contact Information and Legal Entity */}
        <section className="surface-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            14. Contact Information and Legal Entity
          </h2>
          <div className="rounded-xl border border-border bg-muted/25 p-4 space-y-1.5 text-xs sm:text-sm text-muted-foreground">
            <p>
              <strong className="text-foreground">Registered legal business name:</strong> Zivofly Hub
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
            For questions about these Terms, account matters or business inquiries, contact:
          </p>
          <div className="space-y-1.5 text-xs sm:text-sm text-muted-foreground leading-relaxed">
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
              <strong className="text-foreground">Privacy:</strong>{' '}
              <a
                href="mailto:privacy@zivofly.app"
                className="text-primary underline font-medium"
              >
                privacy@zivofly.app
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
