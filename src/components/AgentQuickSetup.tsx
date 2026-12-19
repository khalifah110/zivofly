import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles, Store, UtensilsCrossed, Scissors, BedDouble, Stethoscope, Briefcase } from 'lucide-react';

/**
 * Quick setup: the owner picks a ready-made template and answers a few simple
 * questions. "Write it for me" turns the answers into the agent's
 * "Role and duties" text and tone. Nothing is saved until the owner presses
 * the page's normal Save button.
 */

export interface QuickSetupTemplate {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  businessType: string;
  sellsPlaceholder: string;
  duties: string[];
  tone: string;
}

export const AGENT_TEMPLATES: QuickSetupTemplate[] = [
  {
    key: 'shop',
    label: 'Shop',
    icon: Store,
    businessType: 'shop',
    sellsPlaceholder: 'e.g. Ladies shoes and bags, from ₦8,000 to ₦45,000',
    duties: [
      'Answer questions about products, sizes, colours, prices and stock.',
      'Help the customer choose and take their order (items, quantity, name, phone, delivery address).',
      'Explain delivery areas, delivery fees and how long delivery takes.',
    ],
    tone: 'Friendly, helpful and short',
  },
  {
    key: 'restaurant',
    label: 'Restaurant',
    icon: UtensilsCrossed,
    businessType: 'restaurant',
    sellsPlaceholder: 'e.g. Jollof rice, fried rice, grilled chicken, small chops',
    duties: [
      'Share the menu, prices and what is available today.',
      'Take food orders (items, quantity, name, phone, pickup or delivery address).',
      'Take table reservations (date, time, number of people, name, phone).',
    ],
    tone: 'Warm, cheerful and quick',
  },
  {
    key: 'salon',
    label: 'Salon',
    icon: Scissors,
    businessType: 'salon or beauty business',
    sellsPlaceholder: 'e.g. Braids, wigs, nails, makeup, barbing',
    duties: [
      'Explain services, prices and how long each service takes.',
      'Book appointments (service, date, time, name, phone).',
      'Remind customers to arrive on time and what to bring.',
    ],
    tone: 'Friendly, polite and warm',
  },
  {
    key: 'hotel',
    label: 'Hotel',
    icon: BedDouble,
    businessType: 'hotel or short-let',
    sellsPlaceholder: 'e.g. Standard room ₦35,000/night, Deluxe ₦55,000/night',
    duties: [
      'Explain room types, prices, what is included and the house rules.',
      'Take booking requests (check-in date, check-out date, guests, name, phone).',
      'Give directions and check-in / check-out times.',
    ],
    tone: 'Professional, polite and welcoming',
  },
  {
    key: 'clinic',
    label: 'Clinic',
    icon: Stethoscope,
    businessType: 'clinic or health service',
    sellsPlaceholder: 'e.g. General consultation, lab tests, dental care',
    duties: [
      'Explain services, prices and opening hours.',
      'Book appointments (service, date, time, name, phone).',
      'Never give medical diagnosis or treatment advice. For emergencies, tell the person to go to the nearest hospital or call emergency services right away.',
    ],
    tone: 'Calm, caring and professional',
  },
  {
    key: 'other',
    label: 'Other',
    icon: Briefcase,
    businessType: 'business',
    sellsPlaceholder: 'e.g. What you sell or the services you offer',
    duties: [
      'Answer customer questions about the business, products and services.',
      'Collect the customer details needed to help them (name, phone, what they want).',
    ],
    tone: 'Friendly and professional',
  },
];

export interface QuickSetupAnswers {
  templateKey: string;
  businessName: string;
  sells: string;
  hours: string;
  location: string;
  delivery: string;
  payment: string;
  neverDo: string;
}

const EMPTY_ANSWERS: QuickSetupAnswers = {
  templateKey: 'shop',
  businessName: '',
  sells: '',
  hours: '',
  location: '',
  delivery: '',
  payment: 'Bank transfer. The customer sends the receipt after paying.',
  neverDo: '',
};

/** Builds the "Role and duties" text from the answers. Exported for tests. */
export function buildRoleText(answers: QuickSetupAnswers): string {
  const template =
    AGENT_TEMPLATES.find((t) => t.key === answers.templateKey) || AGENT_TEMPLATES[AGENT_TEMPLATES.length - 1];
  const name = answers.businessName.trim() || 'our business';
  const lines: string[] = [];

  lines.push(`You work for ${name}, a ${template.businessType}. You talk to customers like a friendly, well-informed member of staff.`);
  lines.push('');
  lines.push('Your duties:');
  template.duties.forEach((d) => lines.push(`- ${d}`));
  lines.push('');
  lines.push('Business facts:');
  if (answers.sells.trim()) lines.push(`- What we sell / our services: ${answers.sells.trim()}`);
  if (answers.hours.trim()) lines.push(`- Opening hours: ${answers.hours.trim()}`);
  if (answers.location.trim()) lines.push(`- Location: ${answers.location.trim()}`);
  if (answers.delivery.trim()) lines.push(`- Delivery: ${answers.delivery.trim()}`);
  if (answers.payment.trim()) lines.push(`- Payment: ${answers.payment.trim()}`);
  lines.push('');
  lines.push('Rules:');
  lines.push('- Never say a payment has been received or confirmed. Tell the customer our team will check the payment and confirm it to them.');
  lines.push('- Never make up prices, stock, discounts or policies. If you are not sure, say a team member will get back to them.');
  lines.push('- Keep replies short and clear. Reply in the language the customer uses.');
  if (answers.neverDo.trim()) lines.push(`- Never do this: ${answers.neverDo.trim()}`);

  return lines.join('\n');
}

interface AgentQuickSetupProps {
  hasExistingRole: boolean;
  onApply: (roleText: string, tone: string, suggestedName: string) => void;
}

const inputClass =
  'w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none shadow-2xs';

export const AgentQuickSetup: React.FC<AgentQuickSetupProps> = ({ hasExistingRole, onApply }) => {
  const [open, setOpen] = useState(!hasExistingRole);
  const [answers, setAnswers] = useState<QuickSetupAnswers>(EMPTY_ANSWERS);
  const template = AGENT_TEMPLATES.find((t) => t.key === answers.templateKey) || AGENT_TEMPLATES[0];

  const set = (key: keyof QuickSetupAnswers) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setAnswers((prev) => ({ ...prev, [key]: e.target.value }));

  const handleApply = () => {
    if (
      hasExistingRole &&
      !window.confirm('This will replace the text in "Role and duties" and "Tone". Continue?')
    ) {
      return;
    }
    const suggestedName = answers.businessName.trim()
      ? `${answers.businessName.trim()} Assistant`
      : '';
    onApply(buildRoleText(answers), template.tone, suggestedName);
  };

  return (
    <div className="surface-card rounded-2xl border border-border bg-card p-6 shadow-xs space-y-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <div className="size-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Sparkles className="size-4 text-primary" />
          </div>
          <div>
            <div className="text-sm font-bold text-foreground">Quick setup</div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Pick your business type and answer a few questions. We write the agent's instructions for you.
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="size-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="size-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {open && (
        <div className="space-y-5">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-foreground">Business type</div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {AGENT_TEMPLATES.map((t) => {
                const Icon = t.icon;
                const selected = t.key === answers.templateKey;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, templateKey: t.key }))}
                    className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 text-center transition-all cursor-pointer ${
                      selected
                        ? 'border-primary bg-primary/5 text-foreground font-semibold shadow-2xs'
                        : 'border-border bg-background text-muted-foreground hover:border-primary/50'
                    }`}
                  >
                    <Icon className={`size-5 ${selected ? 'text-primary' : 'text-muted-foreground'}`} />
                    <span className="text-xs">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="qs-business-name" className="text-xs font-bold text-foreground">Business name</label>
              <input id="qs-business-name" type="text" className={inputClass} placeholder="e.g. Amina Fashion House" value={answers.businessName} onChange={set('businessName')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="qs-hours" className="text-xs font-bold text-foreground">Opening hours</label>
              <input id="qs-hours" type="text" className={inputClass} placeholder="e.g. Mon to Sat, 9am to 7pm" value={answers.hours} onChange={set('hours')} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="qs-sells" className="text-xs font-bold text-foreground">What you sell and prices</label>
            <textarea id="qs-sells" rows={3} className={`${inputClass} leading-relaxed`} placeholder={template.sellsPlaceholder} value={answers.sells} onChange={set('sells')} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="qs-location" className="text-xs font-bold text-foreground">Location</label>
              <input id="qs-location" type="text" className={inputClass} placeholder="e.g. Shop 12, Wuse Market, Abuja" value={answers.location} onChange={set('location')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="qs-delivery" className="text-xs font-bold text-foreground">Delivery</label>
              <input id="qs-delivery" type="text" className={inputClass} placeholder="e.g. Abuja ₦2,000 same day; other states 2-4 days" value={answers.delivery} onChange={set('delivery')} />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="qs-payment" className="text-xs font-bold text-foreground">How customers pay</label>
            <input id="qs-payment" type="text" className={inputClass} value={answers.payment} onChange={set('payment')} />
            <p className="text-[11px] text-muted-foreground">
              The agent will never say a payment is confirmed. Your team always checks and confirms payments.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="qs-never" className="text-xs font-bold text-foreground">Anything the agent must never do? (optional)</label>
            <input id="qs-never" type="text" className={inputClass} placeholder="e.g. Never give discounts" value={answers.neverDo} onChange={set('neverDo')} />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-95 transition-opacity shadow-xs cursor-pointer"
            >
              <Sparkles className="size-3.5" />
              <span>Write it for me</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
