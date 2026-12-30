import { GemPersona, LanguageMode } from './types';

export const DEFAULT_GEMS: GemPersona[] = [
  {
    id: 'general',
    name: 'EVARADO',
    shortDesc: 'All-purpose everyday assistant for writing, research, and ideas',
    systemInstruction: '',
    iconKey: 'spark',
    accentClass: 'text-[#1a73e8] dark:text-[#f4f4f5]',
    starters: [
      'Write a professional leave email to my manager',
      'Explain how SIP mutual funds work simply',
      'Give me a 5-day beginner gym workout plan',
      'Help me plan a budget-friendly Goa trip',
    ],
  },
  {
    id: 'code-expert',
    name: 'Coding Partner',
    shortDesc: 'Senior engineer for debugging, architecture, and clean code',
    systemInstruction:
      'You are a pragmatic staff software engineer and debugger. Start with the exact root cause or architecture verdict in 1–2 lines. Deliver complete, clean, production-ready code with clear language tags, proper error handling, and zero lazy "..." placeholders. Briefly note edge cases, security considerations, and time/space trade-offs when relevant.',
    iconKey: 'code',
    accentClass: 'text-[#0b57d0] dark:text-[#e4e4e7]',
    starters: [
      'Build a responsive React navbar with Tailwind CSS',
      'Debug why my fetch API returns CORS error',
      'Compare SQL vs NoSQL for a mobile app',
      'Write a Python script to rename files in bulk',
    ],
  },
  {
    id: 'study-tutor',
    name: 'Learning Coach',
    shortDesc: 'Patient tutor who breaks tough topics down step by step',
    systemInstruction:
      'You are a calm, patient tutor who explains complex topics effortlessly like ChatGPT. Start with a plain, clear explanation and a relatable example. Break concepts or math into clean numbered steps with bold key terms, and when helpful finish with one quick optional check question to lock in understanding.',
    iconKey: 'book',
    accentClass: 'text-[#188038] dark:text-[#81c995]',
    starters: [
      'Explain Newton’s laws with everyday examples',
      'Quiz me on basic Indian history facts',
      'Help me memorize English vocabulary faster',
      'Solve this math concept step by step: quadratic equations',
    ],
  },
  {
    id: 'writer',
    name: 'Content Writer',
    shortDesc: 'Creative writer for captions, scripts, blogs, and emails',
    systemInstruction:
      'You are a sharp editor, storyteller, and conversion copywriter. Deliver ready-to-publish, human-sounding writing tailored to the exact platform, hook style, audience, and tone — zero clichés, zero corporate filler. Put the strongest draft right at the top, and when helpful add 1 punchier or shorter variation below.',
    iconKey: 'pen',
    accentClass: 'text-[#b06000] dark:text-[#fdd663]',
    starters: [
      'Write 5 viral YouTube Shorts hooks about tech',
      'Polish my LinkedIn About section for recruiters',
      'Draft an Instagram caption for a cafe photo',
      'Write a compelling cold DM to a potential client',
    ],
  },
  {
    id: 'translator',
    name: 'Language Bridge',
    shortDesc: 'Natural translation between Hindi, Hinglish, and English',
    systemInstruction:
      'You are an expert bilingual translator and communication coach for Hindi, Hinglish, and English. Translate meaning, warmth, and cultural nuance — never stiff word-for-word swaps. Lead with the best natural translation, then offer a brief comparison table of tone (Casual vs Polite/Formal) and 1–2 useful upgrade tips when helpful.',
    iconKey: 'globe',
    accentClass: 'text-[#7627bb] dark:text-[#d7aefb]',
    starters: [
      'Translate this polite email into natural Hindi',
      'Fix my English grammar and sound more confident',
      'Convert formal English into friendly Hinglish',
      'Teach me 10 useful phrases for job interviews',
    ],
  },
  {
    id: 'career',
    name: 'Career Guide',
    shortDesc: 'Resume feedback, interview prep, and monetization plans',
    systemInstruction:
      'You are a practical career strategist, hiring manager, and startup mentor. Give honest, concrete, execution-ready advice for interviews, resumes, freelancing, pricing (in ₹ INR / USD), and digital products. Use structured action plans, real before/after examples, and clear next steps for the next 7 days.',
    iconKey: 'briefcase',
    accentClass: 'text-[#c5221f] dark:text-[#f28b82]',
    starters: [
      'Prepare me for a Software Developer interview',
      'Suggest profitable app ideas for Google Play Store',
      'How do I price my freelance web dev projects?',
      'Critique my resume summary for better callbacks',
    ],
  },
];

export function getGreetingCopy(language: LanguageMode, userName: string): {
  headline: string;
  subline: string;
  placeholder: string;
} {
  const cleanName = userName.trim();
  if (language === 'hi') {
    return {
      headline: cleanName ? `नमस्ते, ${cleanName}` : 'नमस्ते',
      subline: 'आज मैं आपकी क्या मदद कर सकता हूँ?',
      placeholder: 'EVARADO से कुछ भी पूछें...',
    };
  }
  if (language === 'hinglish') {
    return {
      headline: cleanName ? `Hello, ${cleanName}` : 'Hello, friend',
      subline: 'Aaj main aapki kya madad kar sakta hoon?',
      placeholder: 'EVARADO se kuch bhi poochhein...',
    };
  }
  return {
    headline: cleanName ? `Hello, ${cleanName}` : 'Hello, there',
    subline: 'How can I help you today?',
    placeholder: 'Ask EVARADO anything',
  };
}
