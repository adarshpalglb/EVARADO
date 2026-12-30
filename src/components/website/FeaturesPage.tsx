import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import {
  FEATURE_ITEMS,
  type FeatureCategory,
  WHAT_YOU_CAN_CREATE,
  type WebsitePage,
} from './data';

interface FeaturesPageProps {
  onOpenChat: (opts?: { tool?: 'notes' | 'builder' | 'studio' }) => void;
  onNavigate: (page: WebsitePage) => void;
}

const FILTER_TABS: Array<{ id: FeatureCategory; label: string }> = [
  { id: 'all', label: 'All Features' },
  { id: 'study', label: 'Chat & Study' },
  { id: 'media', label: 'Visual & Media' },
  { id: 'code', label: 'Code & API' },
  { id: 'platform', label: 'Voice & Apps' },
];

export const FeaturesPage: React.FC<FeaturesPageProps> = ({ onOpenChat, onNavigate }) => {
  const [filter, setFilter] = useState<FeatureCategory>('all');
  const visible =
    filter === 'all' ? FEATURE_ITEMS : FEATURE_ITEMS.filter((item) => item.category === filter);

  const handleAction = (target: (typeof FEATURE_ITEMS)[number]['actionTarget']) => {
    if (target === 'api-keys') return onNavigate('api-keys');
    if (target === 'download') return onNavigate('download');
    if (target === 'chat') return onOpenChat();
    return onOpenChat({ tool: target });
  };

  return (
    <div>
      {/* Features Hero */}
      <section className="border-b border-white/[0.08] bg-[#060708]">
        <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 lg:py-20">
          <p className="text-xs font-semibold text-[#76b900]">Complete Capabilities</p>
          <h1
            className="mt-3 max-w-3xl font-display text-[clamp(2.1rem,4.2vw,3.5rem)] font-bold leading-[1.08] tracking-[-0.03em] text-white"
            style={{ textWrap: 'balance' }}
          >
            Everything ERAPO can do and build for you.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#b9c1ca]">
            From real-time multilingual chat and YouTube-to-PDF Hindi study notes to HD artwork,
            hosted websites, voice conversations, and REST APIs — every tool lives inside one fast
            workspace.
          </p>

          {/* Interactive Category Filter Tabs */}
          <div className="mt-9 flex flex-wrap gap-2">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-md border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'border-[#76b900] bg-[#76b900] font-bold text-[#060708]'
                    : 'border-white/12 bg-[#0f1215] text-[#cbd5e1] hover:border-white/30 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Cards Grid */}
      <section className="border-b border-white/[0.08] bg-[#0a0c0e] py-16 sm:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="grid gap-5 md:grid-cols-2">
            {visible.map((feat) => (
              <article
                key={feat.id}
                className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#101316] p-7"
              >
                <div>
                  <div className="text-xs text-[#8b949e]">
                    <span className="font-mono text-[#76b900]">{feat.num}.</span>{' '}
                    <span className="capitalize">{feat.category}</span>
                  </div>
                  <h2 className="mt-2.5 font-display text-xl font-bold text-white">
                    {feat.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#a3a8ae]">{feat.summary}</p>
                  <ul className="mt-5 space-y-2 border-t border-white/[0.07] pt-4">
                    {feat.capabilities.map((cap) => (
                      <li key={cap} className="flex items-start gap-2 text-xs text-[#d1d5db]">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#76b900]" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => handleAction(feat.actionTarget)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#76b900] hover:underline"
                  >
                    <span>{feat.actionLabel}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* What You Can Create */}
      <section className="bg-[#060708] py-16 sm:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#76b900]">Real Outputs</p>
              <h2
                className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                What you can create with ERAPO today.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#9ca3af]">
                Every creation is designed to be downloadable, shareable, and synced straight to
                your account history.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onOpenChat()}
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-[#76b900] px-5 text-sm font-bold text-[#060708] hover:bg-[#8ad300]"
                >
                  <span>Start Creating Now</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('models')}
                  className="inline-flex h-11 items-center rounded-md border border-white/20 px-5 text-sm font-semibold text-white hover:bg-white/[0.08]"
                >
                  Compare Models
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
              {WHAT_YOU_CAN_CREATE.map((item, idx) => (
                <div
                  key={item}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-[#0e1114] p-4"
                >
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#76b900]">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-xs leading-relaxed text-[#e5e7eb]">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
