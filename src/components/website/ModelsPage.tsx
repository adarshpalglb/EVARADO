import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, Check } from 'lucide-react';
import modelsChipImg from '../../assets/images/chanakya_models_chip_1798633472848.jpg';
import type { ModelTier } from '../../lib/types';
import { MODEL_PIPELINE_STEPS, MODEL_SPECS, type WebsitePage } from './data';

interface ModelsPageProps {
  onTryModel: (model: ModelTier) => void;
  onNavigate: (page: WebsitePage) => void;
}

export const ModelsPage: React.FC<ModelsPageProps> = ({ onTryModel, onNavigate }) => {
  const [selectedId, setSelectedId] = useState<ModelTier>('flash');
  const active = MODEL_SPECS.find((m) => m.id === selectedId) || MODEL_SPECS[0];

  return (
    <div>
      {/* Models Hero */}
      <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#060708]">
        <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold text-[#76b900]">Model Architecture</p>
            <h1
              className="mt-3 font-display text-[clamp(2.1rem,4.2vw,3.5rem)] font-bold leading-[1.08] tracking-[-0.03em] text-white"
              style={{ textWrap: 'balance' }}
            >
              Four tuned engines. Built for speed and deep reasoning.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#b9c1ca]">
              From instant Hinglish conversations on ERAPO Lite to verified multi-step problem
              solving on ERAPO Pro and Ultra — understand how each model works and pick the best
              one for your task.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onTryModel('flash')}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-[#76b900] px-5 text-sm font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
              >
                <span>Try Models in Chat</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('api-keys')}
                className="inline-flex h-11 items-center gap-2 rounded-md border border-white/20 px-5 text-sm font-semibold text-white hover:bg-white/[0.08]"
              >
                <span>Use via REST API</span>
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0e1114] lg:col-span-5">
            <img
              src={modelsChipImg}
              alt="ERAPO neural compute silicon macro photograph"
              referrerPolicy="no-referrer"
              className="h-64 w-full object-cover sm:h-72 lg:h-80"
            />
          </div>
        </div>
      </section>

      {/* How ERAPO Models Work */}
      <section className="border-b border-white/[0.08] bg-[#0a0c0e] py-16 sm:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#76b900]">Under The Hood</p>
            <h2
              className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              How every ERAPO response is produced.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {MODEL_PIPELINE_STEPS.map((item) => (
              <div
                key={item.step}
                className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#101316] p-6"
              >
                <span className="font-mono text-xs font-semibold text-[#76b900]">
                  Step {item.step}
                </span>
                <h3 className="mt-3 font-display text-base font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[#a3a8ae]">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Deep Breakdown of Every Model */}
      <section className="border-b border-white/[0.08] bg-[#060708] py-16 sm:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold text-[#76b900]">Explore Each Tier</p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Flash, Lite, Pro &amp; Ultra explained
              </h2>
            </div>

            <div className="inline-flex flex-wrap gap-1.5 rounded-lg border border-white/10 bg-[#0d1013] p-1">
              {MODEL_SPECS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedId(m.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedId === m.id
                      ? 'bg-[#76b900] font-bold text-[#060708]'
                      : 'text-[#a3a8ae] hover:text-white'
                  }`}
                >
                  {m.shortName}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Spotlight */}
          <div className="mt-8 rounded-2xl border border-white/[0.09] bg-[#0e1114] p-7 sm:p-9">
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <div className="text-xs text-[#9ca3af]">
                  <span>{active.role}</span>
                  <span aria-hidden="true" className="mx-2 text-white/25">·</span>
                  <span className="font-mono text-[#76b900]">model: &quot;{active.id}&quot;</span>
                </div>
                <h3 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
                  {active.name}
                </h3>
                <p className="mt-2 text-sm font-medium text-[#76b900]">{active.tagline}</p>
                <p className="mt-4 text-sm leading-relaxed text-[#c5cbd3]">{active.description}</p>

                <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#090b0d] p-5">
                  <h4 className="text-xs font-semibold text-white">How {active.name} Works</h4>
                  <p className="mt-2 text-xs leading-relaxed text-[#a3a8ae]">{active.howItWorks}</p>
                </div>

                <div className="mt-6">
                  <h4 className="text-xs font-semibold text-white">Key Strengths</h4>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {active.strengths.map((s) => (
                      <li key={s} className="flex items-start gap-2 text-xs text-[#c5cbd3]">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#76b900]" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onTryModel(active.id)}
                    className="inline-flex h-11 items-center gap-2 rounded-md bg-[#76b900] px-5 text-sm font-bold text-[#060708] hover:bg-[#8ad300]"
                  >
                    <span>Start Chat with {active.shortName}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('api-keys')}
                    className="inline-flex items-center gap-1 text-sm font-medium text-[#d1d5db] hover:text-white"
                  >
                    <span>API Quickstart</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-6 border-t border-white/[0.08] pt-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
                <div>
                  <h4 className="text-xs font-semibold text-white">Specifications</h4>
                  <dl className="mt-4 divide-y divide-white/[0.07] text-xs">
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#8b949e]">Reasoning Mode</dt>
                      <dd className="text-right font-medium text-white">{active.thinking}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#8b949e]">Speed Profile</dt>
                      <dd className="text-right font-medium text-white">{active.speed}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#8b949e]">Conversation Style</dt>
                      <dd className="text-right font-medium text-white">{active.contextStyle}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#8b949e]">Languages</dt>
                      <dd className="text-right font-medium text-white">{active.languages}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-2.5">
                      <dt className="text-[#8b949e]">Credit Cost</dt>
                      <dd className="text-right font-mono tabular-nums text-[#76b900]">
                        {active.cost}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-white">Example Prompts to Try</h4>
                  <div className="mt-3 space-y-2">
                    {active.examplePrompts.map((p) => (
                      <div
                        key={p}
                        className="rounded-lg border border-white/[0.07] bg-[#090b0d] px-3.5 py-2.5 text-xs text-[#c5cbd3]"
                      >
                        &ldquo;{p}&rdquo;
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* All 4 Models Overview Grid */}
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {MODEL_SPECS.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0b0d10] p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#8b949e]">
                    <span>{m.role}</span>
                    <span className="font-mono text-[#76b900]">{m.id}</span>
                  </div>
                  <h3 className="mt-2 font-display text-xl font-bold text-white">{m.name}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#a3a8ae]">{m.howItWorks}</p>
                  <p className="mt-3 text-xs text-[#d1d5db]">
                    <span className="text-[#8b949e]">Best for: </span>
                    {m.bestFor.join(' · ')}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-white/[0.07] pt-4">
                  <span className="font-mono text-xs tabular-nums text-[#9ca3af]">{m.cost}</span>
                  <button
                    type="button"
                    onClick={() => onTryModel(m.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#76b900] hover:underline"
                  >
                    <span>Try {m.shortName}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Comparison Matrix */}
          <div id="models-compare" className="mt-10 scroll-mt-24 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0b0d0f]">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-[#8b949e]">
                  <th className="px-6 py-4">Model</th>
                  <th className="px-6 py-4">API ID</th>
                  <th className="px-6 py-4">Reasoning Depth</th>
                  <th className="px-6 py-4">Speed</th>
                  <th className="px-6 py-4">Credits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-[#d1d5db]">
                {MODEL_SPECS.map((m) => (
                  <tr
                    key={m.id}
                    onClick={() => setSelectedId(m.id)}
                    className={`cursor-pointer transition-colors hover:bg-white/[0.03] ${
                      m.id === selectedId ? 'bg-[#76b900]/[0.07]' : ''
                    }`}
                  >
                    <td className="px-6 py-4 font-semibold text-white">{m.name}</td>
                    <td className="px-6 py-4 font-mono text-xs text-[#76b900]">{m.id}</td>
                    <td className="px-6 py-4 text-xs">{m.thinking}</td>
                    <td className="px-6 py-4 text-xs">{m.speed}</td>
                    <td className="px-6 py-4 font-mono text-xs tabular-nums">{m.cost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
