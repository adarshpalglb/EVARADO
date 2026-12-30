import React, { useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import heroComputeImg from '../../assets/images/chanakya_hero_compute_1798633471722.jpg';
import { ABOUT_FAQ, type WebsitePage } from './data';

interface AboutPageProps {
  onOpenChat: () => void;
  onNavigate: (page: WebsitePage) => void;
  onOpenPolicies: () => void;
}

const PRINCIPLES = [
  {
    num: '01',
    title: 'Clarity Over Fluff',
    desc: 'Every answer is written to be clear, complete, and immediately useful — never cut short or padded with empty filler.',
  },
  {
    num: '02',
    title: 'Built for Indian Languages',
    desc: 'Natural English, Hinglish, and Hindi (Devanagari) are first-class citizens across chat, voice, and generated PDF notes.',
  },
  {
    num: '03',
    title: 'Fast on Every Device',
    desc: 'Tuned to run smoothly on desktop browsers, low-bandwidth phones, installable PWAs, and Android APKs.',
  },
  {
    num: '04',
    title: 'Privacy & Security First',
    desc: 'Verified Google & Email authentication, hashed revocable API keys, server-side secret protection, and clear account controls.',
  },
];

export const AboutPage: React.FC<AboutPageProps> = ({
  onOpenChat,
  onNavigate,
  onOpenPolicies,
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div>
      {/* About Hero */}
      <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#060708]">
        <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold text-[#76b900]">About ERAPO</p>
            <h1
              className="mt-3 font-display text-[clamp(2.1rem,4.2vw,3.5rem)] font-bold leading-[1.08] tracking-[-0.03em] text-white"
              style={{ textWrap: 'balance' }}
            >
              Sharp, accessible AI designed for students, creators, and builders.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#b9c1ca]">
              ERAPO was created to give everyday users a fast, honest, all-in-one AI platform
              that speaks their language — combining deep reasoning, live search, Hindi PDF notes,
              visual design, app building, and developer APIs under one clean roof.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenChat}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-[#76b900] px-5 text-sm font-bold text-[#060708] hover:bg-[#8ad300]"
              >
                <span>Start Using ERAPO</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('features')}
                className="inline-flex h-11 items-center rounded-md border border-white/20 px-5 text-sm font-semibold text-white hover:bg-white/[0.08]"
              >
                Explore All Features
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0e1114] lg:col-span-5">
            <img
              src={heroComputeImg}
              alt="ERAPO core architecture visual"
              referrerPolicy="no-referrer"
              className="h-64 w-full object-cover sm:h-72 lg:h-80"
            />
          </div>
        </div>
      </section>

      {/* Principles */}
      <section className="border-b border-white/[0.08] bg-[#0a0c0e] py-16 sm:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#76b900]">Core Principles</p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              What guides every release.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map((p) => (
              <div
                key={p.num}
                className="rounded-2xl border border-white/[0.08] bg-[#101316] p-6"
              >
                <span className="font-mono text-xs font-semibold text-[#76b900]">{p.num}.</span>
                <h3 className="mt-3 font-display text-base font-bold text-white">{p.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[#a3a8ae]">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Creator / Founder Section */}
      <section className="border-b border-white/[0.08] bg-[#060708] py-16 sm:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="grid gap-8 rounded-2xl border border-white/[0.09] bg-[#0e1114] p-8 sm:p-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8">
              <p className="text-xs font-semibold text-[#76b900]">Founder &amp; Creator</p>
              <h2 className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">
                Made by Adarsh Pal
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#b9c1ca]">
                ERAPO is independently envisioned, built, and continuously improved by{' '}
                <strong className="font-semibold text-white">Adarsh Pal</strong> with a simple goal:
                make powerful, practical AI tools effortless for Indian students, developers, and
                creators across web and Android.
              </p>
            </div>
            <div className="flex flex-col gap-3 border-t border-white/[0.08] pt-6 text-xs text-[#a3a8ae] lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
              <div>
                <div className="text-[#8b949e]">Platforms</div>
                <div className="mt-0.5 font-medium text-white">Web App · PWA · Android APK</div>
              </div>
              <div>
                <div className="text-[#8b949e]">Developer Support</div>
                <div className="mt-0.5 font-medium text-white">REST API &amp; Cloud Sync</div>
              </div>
              <button
                type="button"
                onClick={onOpenPolicies}
                className="mt-1 w-fit text-xs font-semibold text-[#76b900] hover:underline"
              >
                Read Privacy Policy &amp; Terms
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="faq" className="scroll-mt-20 bg-[#0a0c0e] py-16 sm:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#76b900]">Questions &amp; Answers</p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="mt-8 divide-y divide-white/[0.08] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101316]">
            {ABOUT_FAQ.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-white/[0.03]"
                  >
                    <span className="text-sm font-semibold text-white">{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#9ca3af] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#76b900]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm leading-relaxed text-[#a3a8ae]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
