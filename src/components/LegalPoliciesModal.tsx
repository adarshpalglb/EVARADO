import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  FileText,
  Mail,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { FREE_DAILY_LIMIT } from '../lib/types';

export type PolicyTab = 'privacy' | 'terms' | 'refund' | 'pricing' | 'contact';

interface LegalPoliciesModalProps {
  open: boolean;
  initialTab?: PolicyTab;
  onClose: () => void;
}

const SUPPORT_EMAIL = 'chanakaya.ai@gmail.com';
const LAST_UPDATED = 'December 29, 2026';

export const LegalPoliciesModal: React.FC<LegalPoliciesModalProps> = ({
  open,
  initialTab = 'privacy',
  onClose,
}) => {
  const [tab, setTab] = useState<PolicyTab>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const tabs: { id: PolicyTab; label: string; icon: React.ReactNode }[] = [
    { id: 'privacy', label: 'Privacy Policy', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: 'terms', label: 'Terms', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'refund', label: 'Refund Policy', icon: <RotateCcw className="h-3.5 w-3.5" /> },
    { id: 'pricing', label: 'Pricing', icon: <CreditCard className="h-3.5 w-3.5" /> },
    { id: 'contact', label: 'Customer Service', icon: <Mail className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Policies and Terms"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.08] px-5 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              Policies, Terms &amp; Customer Service
            </h2>
            <p className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
              EVARADO · Last updated {LAST_UPDATED}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close policies"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-black/[0.08] px-4 py-2 dark:border-white/[0.08]">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#d3e3fd] text-[#041e49] dark:bg-[#27272a] dark:text-[#f4f4f5]'
                    : 'text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5 text-xs leading-relaxed text-[#444746] sm:text-[13px] dark:text-[#d4d4d8]">
          {tab === 'privacy' && (
            <>
              <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Privacy Policy
              </h3>
              <p>
                EVARADO respects your privacy. This policy explains what information we collect,
                how we use it, and how you control your data.
              </p>
              <div className="space-y-2 rounded-2xl bg-[#f8fafd] p-4 dark:bg-[#1c1c1f]/70">
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">1. Account & Sync Data:</strong>{' '}
                  When you sign in with Google or create an Email/Password account, we store your
                  display name, email, optional country/phone details, profile photo URL, saved
                  conversations, custom Gems, and studio drafts securely in Firebase Firestore strictly
                  tied to your verified account.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">2. Local Storage:</strong>{' '}
                  Guest chats, theme preferences, and language settings are stored locally on your
                  device. You can clear all local data anytime from <strong>Settings</strong>.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">3. Google Workspace Access:</strong>{' '}
                  If you choose to connect Gmail, Google Calendar, or Google Drive, access tokens
                  stay strictly in memory for your active session (never saved to browser storage) and
                  are cleared when you disconnect or sign out. Sending emails or adding/deleting
                  events always requires your explicit confirmation.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">4. Payments & Security:</strong>{' '}
                  We never store your card, UPI PIN, or bank details. All paid transactions are
                  processed securely by Razorpay and verified server-side via HMAC-SHA256 signatures.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">5. No Data Selling, Deletion &amp; Privacy Help:</strong>{' '}
                  We do not sell personal data to third parties. If you have any privacy concern,
                  account issue, or want permanent cloud data/account deletion, email us directly at{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-medium text-[#1a73e8] underline dark:text-[#f4f4f5]"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">6. Advertising &amp; Google AdSense:</strong>{' '}
                  Free and signed-out sessions may display non-intrusive ads served by Google AdSense
                  to help keep EVARADO free. Third-party vendors, including Google, use cookies
                  to serve ads based on your prior visits to this or other websites. You may opt out
                  of personalized advertising anytime via{' '}
                  <a
                    href="https://adssettings.google.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#1a73e8] underline dark:text-[#f4f4f5]"
                  >
                    Google Ads Settings
                  </a>
                  . EVARADO Pro subscribers enjoy a completely ad-free experience.
                </p>
              </div>
            </>
          )}

          {tab === 'terms' && (
            <>
              <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Terms & Conditions
              </h3>
              <p>
                By accessing or using <strong>EVARADO</strong>, you agree to the following terms:
              </p>
              <div className="space-y-2 rounded-2xl bg-[#f8fafd] p-4 dark:bg-[#1c1c1f]/70">
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">1. Acceptable Use:</strong>{' '}
                  You agree not to use EVARADO for illegal activity, malware generation, spam,
                  harassment, fraud, automated scraping, or attempts to bypass security controls and
                  rate limits.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">2. AI Accuracy Disclaimer:</strong>{' '}
                  AI responses, generated HTML apps, financial calculations, and summaries are provided
                  for informational and productivity purposes. Always double-check important medical,
                  legal, tax, or financial decisions with a qualified professional.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">3. Monthly Credit Limits & Pro Plan:</strong>{' '}
                  Free accounts include{' '}
                  <strong>{FREE_DAILY_LIMIT.toLocaleString()} credits per month</strong> (renewed automatically every month; 1 credit/chat, 10/image, 50/video max 10s, 100/website). Referral bonus credits (+50 per referral, 600 at 10 referrals) remain valid for 1 month on Free plans. Attempting to abuse quotas or share developer API keys publicly may result in key revocation or temporary throttling.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">4. Generated Content & Sandboxed Apps:</strong>{' '}
                  You are responsible for reviewing any code, scripts, emails, or media generated by
                  the app before publishing or sending them externally.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">5. Service Availability:</strong>{' '}
                  Features may evolve, pause, or be updated over time to improve security, speed, and
                  reliability.
                </p>
              </div>
            </>
          )}

          {tab === 'refund' && (
            <>
              <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Cancellation & Refund Policy
              </h3>
              <p>
                EVARADO offers a generous free tier ({FREE_DAILY_LIMIT.toLocaleString()}{' '}
                credits/month) so you can fully test chats, Studio, and App Builder before ever purchasing a paid plan.
              </p>
              <div className="space-y-2 rounded-2xl bg-[#f8fafd] p-4 dark:bg-[#1c1c1f]/70">
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">1. Cancellation:</strong>{' '}
                  You may cancel or choose not to renew your EVARADO Pro plan anytime by contacting{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-medium text-[#1a73e8] underline dark:text-[#f4f4f5]"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  . Your plan remains active through the end of the paid period.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">2. Eligible Refunds:</strong>{' '}
                  Duplicate charges, failed payment debits where Pro was not activated, or billing
                  disputes reported within <strong>7 days</strong> of the transaction are eligible
                  for a full refund review.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">3. Processing Time:</strong>{' '}
                  Approved refunds are returned to the original payment method via Razorpay within{' '}
                  <strong>5–7 business days</strong>.
                </p>
                <p>
                  <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">4. How to Request:</strong>{' '}
                  Send your registered Google email and Razorpay Payment ID to{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-medium text-[#1a73e8] underline dark:text-[#f4f4f5]"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </div>
            </>
          )}

          {tab === 'pricing' && (
            <>
              <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Pricing & Plans
              </h3>
              <p>
                Transparent regional pricing for EVARADO digital services — India (INR via
                UPI/Cards/NetBanking) and International (USD via Credit/Debit Card):
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#f8fafd] p-4 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/70 dark:ring-white/10">
                  <div className="text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Free Plan
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#1f1f1f] dark:text-white">
                    ₹0 / $0 <span className="text-xs font-normal text-[#5f6368] dark:text-[#a1a1aa]">forever</span>
                  </div>
                  <ul className="mt-3 list-disc space-y-1 pl-4 text-xs">
                    <li>{FREE_DAILY_LIMIT.toLocaleString()} monthly credits (auto-renewed)</li>
                    <li>1/chat · 10/image · 50/video (max 10s) · 100/site</li>
                    <li>Referrals: +50 credits (10 referrals = 600, 1 mo)</li>
                    <li>AI App Builder & Create Studio preview</li>
                  </ul>
                </div>

                <div className="rounded-2xl bg-[#eaf2ff] p-4 ring-1 ring-[#1a73e8]/30 dark:bg-[#1c1c1f] dark:ring-white/[0.25]/35">
                  <div className="text-sm font-semibold text-[#041e49] dark:text-white">
                    EVARADO Pro
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold text-[#041e49] dark:text-white">
                    ₹299 <span className="text-xs font-normal text-[#444746] dark:text-[#d4d4d8]">/mo (India)</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#444746] dark:text-[#d4d4d8]">
                    Annual: ₹2,390/yr (₹199/mo · Save 33%)
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-[#041e49] dark:text-white">
                    International: $9/mo · $72/yr ($6/mo) via Credit Card
                  </div>
                  <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[#041e49] dark:text-[#f4f4f5]">
                    <li>Unlimited monthly messages, images, videos & websites</li>
                    <li>Live Website Hosting (/site/your-slug) via Paid Model</li>
                    <li>Deep Thinking reasoning model</li>
                    <li>Unlimited Developer API calls & priority speed</li>
                  </ul>
                </div>
              </div>
              <p className="text-[11.5px] text-[#5f6368] dark:text-[#a1a1aa]">
                All services are delivered digitally and instantaneously inside the EVARADO web
                app—no physical shipping applies.
              </p>
            </>
          )}

          {tab === 'contact' && (
            <>
              <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Customer Service &amp; Support
              </h3>
              <p>
                Facing any problem with your account, credits, billing, app download, or privacy?
                Email our customer service team directly—anyone with any issue can write to us at{' '}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-medium text-[#1a73e8] underline dark:text-[#f4f4f5]"
                >
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
              <div className="space-y-2.5 rounded-2xl bg-[#f8fafd] p-4 dark:bg-[#1c1c1f]/70">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#5f6368] dark:text-[#a1a1aa]">
                    App Name &amp; Creator
                  </div>
                  <div className="font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                    EVARADO · Made by Adarsh Pal
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#5f6368] dark:text-[#a1a1aa]">
                    Customer Service &amp; Privacy Email
                  </div>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-medium text-[#1a73e8] underline dark:text-[#f4f4f5]"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#5f6368] dark:text-[#a1a1aa]">
                    Support Hours & Response Time
                  </div>
                  <div className="text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Monday – Saturday, 10:00 AM – 7:00 PM IST · Typical reply within 24–48 hours
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[#5f6368] dark:text-[#a1a1aa]">
                    Direct Shareable Policy Links
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    /?policy=privacy · /?policy=terms · /?policy=refund · /?policy=pricing · /?policy=contact
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
