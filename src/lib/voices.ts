export type VoiceGender = 'male' | 'female';

export interface VoicePersona {
  id: string;
  name: string;
  gender: VoiceGender;
  geminiVoice: 'Puck' | 'Kore' | 'Charon' | 'Fenrir' | 'Zephyr';
  language: string;
  langLabel: string;
  toneTag: string;
  description: string;
  stylePrompt: string;
  previewText: string;
  accentClass: string;
}

export const VOICE_PERSONAS: VoicePersona[] = [
  {
    id: 'aarav',
    name: 'Aarav',
    gender: 'male',
    geminiVoice: 'Puck',
    language: 'hi-IN',
    langLabel: 'Hindi · Hinglish',
    toneTag: 'Warm Mentor',
    description: 'Friendly, clear, everyday Indian voice',
    stylePrompt: 'Warm, friendly, crystal-clear natural human voice, relaxed conversational pace, zero robotic tone',
    previewText: 'Namaste! Main Aarav hoon, EVARADO ki real-sounding voice. Aap kaise hain?',
    accentClass: 'from-[#1a73e8] to-[#0ea5a4]',
  },
  {
    id: 'priya',
    name: 'Priya',
    gender: 'female',
    geminiVoice: 'Kore',
    language: 'hi-IN',
    langLabel: 'Hindi · Hinglish',
    toneTag: 'Crystal Clear',
    description: 'Bright, polite, studio-quality female voice',
    stylePrompt: 'Bright, warm, articulate, crystal-clear natural female assistant voice, smooth pacing',
    previewText: 'Hello! Main Priya hoon. Main aapke saare sawalon ka clear aur aasan jawab dungi.',
    accentClass: 'from-[#ec4899] to-[#8b5cf6]',
  },
  {
    id: 'vikram',
    name: 'Vikram',
    gender: 'male',
    geminiVoice: 'Charon',
    language: 'en-IN',
    langLabel: 'English · Hindi',
    toneTag: 'Deep Anchor',
    description: 'Rich, steady broadcast & news voice',
    stylePrompt: 'Deep, calm, trustworthy professional news anchor voice, crisp diction, measured natural cadence',
    previewText: 'Good evening. I am Vikram, delivering clear, grounded updates whenever you need them.',
    accentClass: 'from-[#334155] to-[#1e3a8a]',
  },
  {
    id: 'ananya',
    name: 'Ananya',
    gender: 'female',
    geminiVoice: 'Zephyr',
    language: 'hi-IN',
    langLabel: 'Hindi · English',
    toneTag: 'Calm Story',
    description: 'Soft, soothing voice for long listening',
    stylePrompt: 'Soft, gentle, soothing, natural storyteller voice, calm comforting warmth, unhurried',
    previewText: 'Hi, I am Ananya. Sit back and listen comfortably while I explain things step by step.',
    accentClass: 'from-[#0ea5a4] to-[#10b981]',
  },
  {
    id: 'kabir',
    name: 'Kabir',
    gender: 'male',
    geminiVoice: 'Fenrir',
    language: 'en-IN',
    langLabel: 'Hinglish · English',
    toneTag: 'Energetic',
    description: 'Upbeat creator & tech podcast host',
    stylePrompt: 'Confident, upbeat, energetic young podcast host voice, expressive, crisp and engaging',
    previewText: 'Hey buddy! Kabir here. Let us dive right in and get this built fast and clean!',
    accentClass: 'from-[#f97316] to-[#e11d48]',
  },
  {
    id: 'meera',
    name: 'Meera',
    gender: 'female',
    geminiVoice: 'Kore',
    language: 'hi-IN',
    langLabel: 'Hindi · Hinglish',
    toneTag: 'Expressive',
    description: 'Lively, natural friend for casual chats',
    stylePrompt: 'Warm, expressive, smiling everyday friend voice, natural Hindi-English inflection, lively yet gentle',
    previewText: 'Arre wah! Main Meera hoon — bilkul natural aur clear aawaaz me baat karne ke liye ready!',
    accentClass: 'from-[#a855f7] to-[#6366f1]',
  },
  {
    id: 'rohan',
    name: 'Rohan',
    gender: 'male',
    geminiVoice: 'Puck',
    language: 'en-IN',
    langLabel: 'English · Hinglish',
    toneTag: 'Sharp Tutor',
    description: 'Clear, focused pace for study & coding',
    stylePrompt: 'Clear, articulate, encouraging teacher voice, steady crisp rhythm ideal for learning',
    previewText: 'Hey there, I am Rohan. I break tough coding and study topics down cleanly.',
    accentClass: 'from-[#0284c7] to-[#4f46e5]',
  },
  {
    id: 'sia',
    name: 'Sia',
    gender: 'female',
    geminiVoice: 'Zephyr',
    language: 'en-US',
    langLabel: 'English (Global)',
    toneTag: 'Studio Soft',
    description: 'Smooth international narrator voice',
    stylePrompt: 'Silky, neutral international studio narrator voice, effortless clarity, warm natural pauses',
    previewText: 'Hello, I am Sia. Clear, smooth, and natural speech for effortless listening.',
    accentClass: 'from-[#0f766e] to-[#2563eb]',
  },
];

export const DEFAULT_VOICE_ID = 'aarav';

export function getVoiceById(voiceId?: string): VoicePersona {
  if (!voiceId) return VOICE_PERSONAS[0];
  return VOICE_PERSONAS.find((v) => v.id === voiceId) || VOICE_PERSONAS[0];
}
