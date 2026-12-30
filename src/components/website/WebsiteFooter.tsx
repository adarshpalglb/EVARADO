import React from 'react';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { LuminaStar } from '../LuminaStar';
import type { WebsitePage } from './data';

interface WebsiteFooterProps {
  activePage: WebsitePage;
  isAdmin: boolean;
  onNavigate: (page: WebsitePage, sectionId?: string) => void;
  onOpenChat: () => void;
  onOpenAdmin: () => void;
  onOpenUpgrade: () => void;
  onOpenPolicies: () => void;
}

export const WebsiteFooter: React.FC<WebsiteFooterProps> = ({
  activePage,
  isAdmin,
  onNavigate,
  onOpenChat,
  onOpenAdmin,
  onOpenUpgrade,
  onOpenPolicies,
}) => {
  const linkClass = (page?: WebsitePage) =>
    `text-left text-xs transition-colors ${
      page && activePage === page
        ? 'font-semibold text-[#76b900]'
        : 'text-[#9ca3af] hover:text-white'
    }`;

  return (
    <footer className="border-t border-white/[0.08] bg-[#050607]">
      <div className="mx-auto max-w-[1240px] px-5 pt-14 pb-10 sm:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="lg:col-span-4">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-white"
            >
              <LuminaStar size={26} />
              <span>ERAPO</span>
            </button>
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-[#9ca3af]">
              Fast multilingual AI assistant built for everyday answers, exam-ready Hindi &amp;
              English PDF notes, visual creation, web building, and developer APIs.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenChat}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#76b900] px-4 text-xs font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
              >
                <span>Open Web Chat</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('download')}
                className="inline-flex h-9 items-center rounded-md border border-white/15 px-3.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.08]"
              >
                Get App
              </button>
            </div>
          </div>

          {/* Explore */}
          <div className="lg:col-span-2">
            <h3 className="text-xs font-semibold text-white">Explore</h3>
            <ul className="mt-3.5 space-y-2.5">
              <li>
                <button type="button" onClick={() => onNavigate('home')} className={linkClass('home')}>
                  Home
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('models')} className={linkClass('models')}>
                  AI Models
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('features')} className={linkClass('features')}>
                  Features
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('about')} className={linkClass('about')}>
                  About ERAPO
                </button>
              </li>
            </ul>
          </div>

          {/* Developers & App */}
          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold text-white">Developers &amp; Apps</h3>
            <ul className="mt-3.5 space-y-2.5">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('api-keys')}
                  className={linkClass('api-keys')}
                >
                  API Keys &amp; Quickstart
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('download')}
                  className={linkClass('download')}
                >
                  Download App (Android / Web)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('models', 'models-compare')}
                  className={linkClass()}
                >
                  Flash · Lite · Pro · Ultra
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenUpgrade} className={linkClass()}>
                  Plans &amp; Pro Upgrade
                </button>
              </li>
            </ul>
          </div>

          {/* Legal & Admin */}
          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold text-white">Account &amp; Legal</h3>
            <ul className="mt-3.5 space-y-2.5">
              <li>
                <button type="button" onClick={onOpenPolicies} className={linkClass()}>
                  Privacy Policy &amp; Terms
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('about', 'faq')}
                  className={linkClass()}
                >
                  Frequently Asked Questions
                </button>
              </li>
              {isAdmin && (
                <>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('admin')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#76b900] hover:underline"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Website Visit Dashboard</span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className={linkClass()}
                    >
                      Full App Admin Panel
                    </button>
                  </li>
                </>
              )}
            </ul>
          </div>
        </div>

        {/* Bottom Copyright & Credit Bar */}
        <div className="mt-12 flex flex-col justify-between gap-3 border-t border-white/[0.08] pt-6 text-xs text-[#8b949e] sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} ERAPO. All rights reserved.</p>
          <p className="font-medium text-[#d1d5db]">
            Made by <span className="font-semibold text-white">Adarsh Pal</span>
          </p>
        </div>
      </div>
    </footer>
  );
};
