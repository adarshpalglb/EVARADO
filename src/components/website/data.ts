import type { ModelTier } from '../../lib/types';

export type WebsitePage =
  | 'home'
  | 'models'
  | 'features'
  | 'api-keys'
  | 'download'
  | 'about'
  | 'admin';

export const DEFAULT_DOWNLOAD_URL = 'https://chanakaya.ai.studio/';
export const OFFICIAL_WEBSITE_URL = 'https://eraapo.ai.studio/';

export const WEBSITE_PATHS: Record<WebsitePage, string> = {
  home: '/erapo',
  models: '/erapo/models',
  features: '/erapo/features',
  'api-keys': '/erapo/api-keys',
  download: '/erapo/download',
  about: '/erapo/about',
  admin: '/erapo/admin',
};

export function parseWebsitePageFromPath(pathname: string, search = ''): WebsitePage | null {
  const p = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (p === '/erapo/admin' || p === '/website/admin' || p === '/admin') return 'admin';
  if (p === '/erapo/models' || p === '/website/models' || p === '/models') return 'models';
  if (p === '/erapo/features' || p === '/website/features' || p === '/features') return 'features';
  if (
    p === '/erapo/api-keys' ||
    p === '/erapo/api' ||
    p === '/website/api-keys' ||
    p === '/website/api' ||
    p === '/api-keys'
  ) {
    return 'api-keys';
  }
  if (p === '/erapo/download' || p === '/website/download' || p === '/download') return 'download';
  if (p === '/erapo/about' || p === '/website/about' || p === '/about') return 'about';
  if (p === '/erapo' || p === '/website' || p === '/home' || p === '/portal') return 'home';
  const qs = new URLSearchParams(search);
  const view = (qs.get('view') || '').toLowerCase();
  if (view === 'erapo' || view === 'website') return 'home';
  if (
    view === 'models' ||
    view === 'features' ||
    view === 'api-keys' ||
    view === 'download' ||
    view === 'about' ||
    view === 'admin'
  ) {
    return view;
  }
  return null;
}

export interface ModelSpec {
  id: ModelTier;
  name: string;
  shortName: string;
  role: string;
  tagline: string;
  description: string;
  howItWorks: string;
  thinking: string;
  speed: string;
  contextStyle: string;
  languages: string;
  bestFor: string[];
  examplePrompts: string[];
  cost: string;
  availability: string;
  strengths: string[];
}

export const MODEL_SPECS: ModelSpec[] = [
  {
    id: 'flash',
    name: 'ERAPO Flash',
    shortName: 'Flash',
    role: 'Primary Everyday Intelligence',
    tagline: 'Instant first token with crisp, complete answers.',
    description:
      'ERAPO Flash is the default engine built to deliver modern, conversational clarity without cutting answers short. It balances speed and depth for daily research, Hindi/Hinglish chat, exam notes, and practical coding.',
    howItWorks:
      'Reads your prompt, detects language and intent automatically, runs lightweight minimal thinking to verify structure, optionally grounds facts with live web search, and streams complete Markdown back within moments.',
    thinking: 'Minimal latency reasoning',
    speed: 'Fastest balanced stream',
    contextStyle: 'Full multi-turn chat & files',
    languages: 'English · Hinglish · Hindi · 10+ languages',
    bestFor: ['Daily research & Q&A', 'Exam study notes & PDFs', 'Quick coding & debugging', 'Natural Hinglish chat'],
    examplePrompts: [
      'Explain DBMS normalization in easy Hinglish with table example',
      'Write a clean responsive navbar using Tailwind CSS',
      'Compare renewable vs non-renewable energy for Class 10 boards',
    ],
    cost: '1 credit / message',
    availability: 'Free & Pro',
    strengths: [
      'Fast first-token streaming for smooth chat flow',
      'Natural Hindi, Hinglish, and English mirroring',
      'Pairs with live web search for fresh facts & news',
      'Powers YouTube & Topic Notes PDF generation',
    ],
  },
  {
    id: 'lite',
    name: 'ERAPO Lite',
    shortName: 'Lite',
    role: 'Ultra-Fast Lightweight Tier',
    tagline: 'Built for snappy mobile speed, drafts, and translations.',
    description:
      'ERAPO Lite is streamlined for quick everyday actions where instant turnaround matters most. Ideal on mobile data connections for rapid replies, crisp summaries, grammar cleanup, and translations.',
    howItWorks:
      'Takes the most direct inference route with low overhead, skips heavy multi-branch deliberation, and outputs concise, ready-to-use answers with concrete examples.',
    thinking: 'Direct fast pass',
    speed: 'Highest throughput',
    contextStyle: 'Snappy short & mid turns',
    languages: 'English · Hinglish · Hindi',
    bestFor: ['Fast translations', 'Short bullet summaries', 'Email & WhatsApp replies', 'Quick word definitions'],
    examplePrompts: [
      'Translate this formal leave letter into polite Hindi',
      'Summarize these 10 meeting lines into 4 crisp bullets',
      'Rewrite this Instagram caption to sound cleaner',
    ],
    cost: '1 credit / message',
    availability: 'Free & Pro',
    strengths: [
      'Lowest response latency on mobile networks',
      'Zero fluff — concise, direct answers',
      'Reliable fallback engine during peak traffic',
      'Great for high-volume API automation scripts',
    ],
  },
  {
    id: 'thinking',
    name: 'ERAPO Pro',
    shortName: 'Pro',
    role: 'Deep Structured Reasoning',
    tagline: 'Multi-step verification across math, logic, and code.',
    description:
      'ERAPO Pro pauses briefly to reason step-by-step before writing your answer. It silently checks equations, code edge cases, logic flaws, and structure — giving dependable, exam- and production-ready outputs.',
    howItWorks:
      'Breaks complex prompts into logical sub-problems, evaluates assumptions and calculations internally, checks edge cases before answering, and formats a clear end-to-end solution.',
    thinking: 'Structured multi-step',
    speed: 'Balanced deep pass',
    contextStyle: 'Long multi-step reasoning',
    languages: 'English · Hinglish · Hindi · Code',
    bestFor: ['JEE / NEET / math solving', 'Full-stack architecture', 'Debugging tricky bugs', 'Business & strategy plans'],
    examplePrompts: [
      'Solve this rotational mechanics problem step-by-step with units',
      'Debug this React useEffect stale closure and explain the root cause',
      'Design a scalable database schema for an online grocery app',
    ],
    cost: '1 credit / message',
    availability: 'Free & Pro',
    strengths: [
      'Catches logic and calculation mistakes before responding',
      'Produces cleaner, modular, bug-free source code',
      'Structured trade-off analysis for real decisions',
      'Ideal for competitive exam preparation & college projects',
    ],
  },
  {
    id: 'ultra',
    name: 'ERAPO Ultra',
    shortName: 'Ultra',
    role: 'Flagship Maximum Depth',
    tagline: 'Highest rigor for demanding builds and deep research.',
    description:
      'ERAPO Ultra allocates extended internal reasoning depth for your hardest questions — complete technical specifications, thorough code audits, nuanced essays, and multi-angle research syntheses.',
    howItWorks:
      'Executes extended verification over formulas, facts, architecture choices, and wording before streaming the final polished response with zero missing steps.',
    thinking: 'Extended verification',
    speed: 'Thorough deep pass',
    contextStyle: 'Deep analytical & long-form',
    languages: 'English · Hinglish · Hindi · Code',
    bestFor: ['Production code audits', 'Technical specs & PRDs', 'Hard physics & proofs', 'Long-form research'],
    examplePrompts: [
      'Audit this Node.js Express authentication flow for security risks',
      'Create a complete 6-month study roadmap for UPSC prelims + mains',
      'Draft a detailed technical specification for a real-time chat system',
    ],
    cost: '1 credit / message',
    availability: 'Free & Pro',
    strengths: [
      'Deepest reasoning verification in the ERAPO lineup',
      'End-to-end complete answers with zero half-done sections',
      'Strong formatting with tables, formulas, and code blocks',
      'Built for developers, analysts, and serious learners',
    ],
  },
];

export const MODEL_PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Prompt & File Understanding',
    description:
      'Detects your language (English, Hinglish, or Hindi), parses attached images or documents, and identifies whether you need chat, code, search, or a creative tool.',
  },
  {
    step: '02',
    title: 'Tier-Aware Reasoning',
    description:
      'Routes the prompt to your chosen engine — Flash, Lite, Pro, or Ultra — applying the right balance of instant speed or extended step-by-step verification.',
  },
  {
    step: '03',
    title: 'Live Grounding When Needed',
    description:
      'For current events, prices, exam updates, or recent facts, pulls fresh web sources and weaves accurate citations straight into the response.',
  },
  {
    step: '04',
    title: 'Real-Time Streaming Output',
    description:
      'Streams formatted Markdown, math formulas, clean code blocks, and tables smoothly token-by-token so you can read immediately without waiting.',
  },
];

export type FeatureCategory = 'all' | 'study' | 'media' | 'code' | 'platform';

export interface FeatureItem {
  id: string;
  num: string;
  category: Exclude<FeatureCategory, 'all'>;
  title: string;
  summary: string;
  capabilities: string[];
  actionLabel: string;
  actionTarget: 'chat' | 'notes' | 'studio' | 'builder' | 'api-keys' | 'download';
}

export const FEATURE_ITEMS: FeatureItem[] = [
  {
    id: 'chat',
    num: '01',
    category: 'study',
    title: 'Streaming AI Chat & Live Web Search',
    summary:
      'Have natural, complete conversations in English, Hinglish, or Hindi with fresh web grounding and clickable source citations.',
    capabilities: [
      'Real-time token streaming with instant stop & regenerate',
      'Automatic live web search for news, facts, and comparisons',
      'Markdown tables, syntax-highlighted code, and clean formatting',
      'Pinned chats, search, rename, and cloud-synced conversation history',
    ],
    actionLabel: 'Open AI Chat',
    actionTarget: 'chat',
  },
  {
    id: 'pdf-maker',
    num: '02',
    category: 'study',
    title: 'Notes PDF Maker (YouTube, Topic & Slides)',
    summary:
      'Turn any YouTube lecture, chapter topic, rough text, or video screenshots into crisp Unicode PDF study notes with real Hindi fonts.',
    capabilities: [
      '3 modes: YouTube Link, Topic / Text, and Video / Images',
      'Crisp Devanagari (Hindi), Hinglish, and English PDF rendering',
      'Includes comparison tables, formulas, exam tips & Q&A flashcards',
      'Drag-and-drop slide reorder, live page previews & mobile share link',
    ],
    actionLabel: 'Open PDF Maker',
    actionTarget: 'notes',
  },
  {
    id: 'visual-studio',
    num: '03',
    category: 'media',
    title: 'Artwork, Posters & Vector Studio',
    summary:
      'Generate sharp custom illustrations, logos, banners, and posters right inside chat — then iterate colors, style, or text in one tap.',
    capabilities: [
      'Smart aspect ratios: 1:1, 3:4, 4:3, and 16:9',
      'Iterative editing (Brighter, Minimal, Dark Glow, Add Title)',
      'Clean 2× HD PNG export & scalable SVG download',
      'Auto-saved in your Recent creations library',
    ],
    actionLabel: 'Open Visual Studio',
    actionTarget: 'studio',
  },
  {
    id: 'image-lab',
    num: '04',
    category: 'media',
    title: 'Image Lab & Exam Photo Compressor',
    summary:
      'Enhance blurry photos, fix lighting, and compress passport photos or signatures to exact 50 KB, 100 KB, or 200 KB exam form limits.',
    capabilities: [
      'Runs privately inside your browser — photos stay on device',
      'Exact KB targets for government & college exam forms',
      'Quick lighting, sharpness, and resize presets',
      'One-tap clean JPG/PNG download',
    ],
    actionLabel: 'Launch App Tools',
    actionTarget: 'chat',
  },
  {
    id: 'app-builder',
    num: '05',
    category: 'code',
    title: 'App Builder & Live Website Hosting',
    summary:
      'Describe any website, landing page, calculator, or portfolio in plain language, inspect and edit the code live, and publish instantly.',
    capabilities: [
      'Generates complete HTML, CSS, and interactive JS apps',
      'Built-in split live preview and code explorer',
      'One-click publishing to a live shareable URL',
      'Save and manage multiple hosted projects per account',
    ],
    actionLabel: 'Open App Builder',
    actionTarget: 'builder',
  },
  {
    id: 'coding',
    num: '06',
    category: 'code',
    title: 'Codex Mode & Full-Stack Debugging',
    summary:
      'Switch to deep reasoning tiers to design architectures, fix stubborn runtime bugs, convert languages, and review security logic.',
    capabilities: [
      'Works across JavaScript, TypeScript, Python, Java, C++, SQL & more',
      'Syntax-highlighted copyable code blocks with clear explanations',
      'Step-by-step root-cause debugging for errors and stack traces',
      'API documentation & integration helpers',
    ],
    actionLabel: 'Code in Chat',
    actionTarget: 'chat',
  },
  {
    id: 'voice',
    num: '07',
    category: 'platform',
    title: 'Live Voice Conversation & Read-Aloud',
    summary:
      'Talk directly with ERAPO using your microphone and hear natural spoken answers in multiple Hindi and English voices.',
    capabilities: [
      'Hands-free live voice overlay for fast queries',
      'One-tap realistic read-aloud on any assistant response',
      'Voice preview selector right inside Settings',
      'Works cleanly on desktop and mobile browsers',
    ],
    actionLabel: 'Try Voice in Chat',
    actionTarget: 'chat',
  },
  {
    id: 'gems',
    num: '08',
    category: 'platform',
    title: 'Custom Gems & Specialist Personas',
    summary:
      'Create custom AI assistants tailored for coding interviews, UPSC prep, fitness coaching, content writing, or your own workflow.',
    capabilities: [
      'Built-in starter Gems ready to use immediately',
      'Save custom system instructions and prompt starters',
      'Instant persona switching per conversation',
      'Synced seamlessly across sessions',
    ],
    actionLabel: 'Explore Gems',
    actionTarget: 'chat',
  },
  {
    id: 'api',
    num: '09',
    category: 'code',
    title: 'Developer REST API & Keys',
    summary:
      'Plug ERAPO directly into your own Android apps, bots, scripts, and internal tools using secure revocable Bearer API keys.',
    capabilities: [
      'Simple POST /api/v1/chat JSON endpoint',
      'Choose Flash, Lite, Pro, or Ultra per API request',
      'SHA-256 hashed server-side storage with one-time key reveal',
      'Live request counter and instant revoke control',
    ],
    actionLabel: 'Manage API Keys',
    actionTarget: 'api-keys',
  },
  {
    id: 'pwa-apk',
    num: '10',
    category: 'platform',
    title: 'Web, Android APK & Google Cloud Sync',
    summary:
      'Install ERAPO as a fast full-screen app on Android, iPhone, or desktop — with Google Auth and real-time cloud sync.',
    capabilities: [
      'Installable PWA & direct Android APK download support',
      'Firebase Auth with Google & verified Email/Password login',
      'Refer & Earn credits + Pro gift code redemption',
      'Light and dark themes synced to your preference',
    ],
    actionLabel: 'Download App',
    actionTarget: 'download',
  },
];

export const WHAT_YOU_CAN_CREATE = [
  'Exam-ready Hindi, Hinglish & English PDF Study Notes',
  'Custom Posters, Logos, Thumbnails & Vector Artwork',
  'Live Hosted Websites, Portfolios & Calculators',
  'Full-Stack Code, Bug Fixes & Database Schemas',
  'Formal Emails, Resumes, Scripts & Social Captions',
  'Step-by-Step Math, Physics & Competitive Exam Solutions',
  'Compressed Exam Form Photos (50 KB / 100 KB / 200 KB)',
  'REST API-Powered Chatbots & Automation Tools',
];

export const ABOUT_FAQ = [
  {
    q: 'What is ERAPO?',
    a: 'ERAPO is a fast, multilingual AI platform created by Adarsh Pal for students, creators, and developers. It brings real-time chat, live web search, Hindi/English PDF study notes, custom artwork, website building, and a developer REST API into one unified workspace.',
  },
  {
    q: 'Is ERAPO free to use?',
    a: 'Yes. Every verified account starts with 1,000 free monthly credits usable across Flash, Lite, Pro, Ultra chat, PDF study notes, and developer API requests. You can also earn bonus credits through referrals or upgrade to Pro for expanded access.',
  },
  {
    q: 'Which languages does ERAPO support?',
    a: 'ERAPO works naturally in English, Hinglish (Hindi written in Roman script), Hindi (Devanagari script), and over 10 additional languages — automatically mirroring the language you type or speak.',
  },
  {
    q: 'Can I use ERAPO as an Android app?',
    a: 'Yes. Open the Download page to install ERAPO directly as an app on Android, iPhone, Windows, or Mac, or download the direct APK whenever published by the owner.',
  },
  {
    q: 'How do Developer API keys work?',
    a: 'Sign in with Google on the API Keys page to generate revocable ovy_live_ keys. Send authenticated POST requests to /api/v1/chat with your prompt and desired model ID (flash, lite, thinking, or ultra). Raw secret keys are shown only once and stored securely hashed.',
  },
];
