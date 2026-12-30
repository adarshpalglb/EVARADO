export type ModelTier = 'lite' | 'flash' | 'thinking' | 'ultra';

export type ThemeMode = 'light' | 'dark' | 'system';

export type LanguageMode = 'auto' | 'en' | 'hi' | 'hinglish';

export type PlanTier = 'free' | 'pro';

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  /** Base64 data without data URL prefix */
  data: string;
  /** Preview URL for images */
  previewUrl?: string;
}

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  modelTier?: ModelTier;
  thought?: string;
  sources?: SourceCitation[];
  attachments?: Omit<AttachmentItem, 'data'>[];
  feedback?: 'up' | 'down' | null;
  followups?: string[];
  generatedImage?: {
    dataUrl: string;
    svg?: string;
    url?: string;
    ratio?: string;
    enhancedPrompt?: string;
    provider?: 'hd-photo' | 'vector';
    title: string;
  };
  isGeneratingImage?: boolean;
  imageRatioHint?: string;
  justGenerated?: boolean;
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  gemId: string;
  modelTier: ModelTier;
  messages: ChatMessage[];
}

export interface GemPersona {
  id: string;
  name: string;
  shortDesc: string;
  systemInstruction: string;
  iconKey: 'spark' | 'code' | 'book' | 'pen' | 'globe' | 'briefcase';
  accentClass: string;
  isCustom?: boolean;
  starters: string[];
}

export interface UsageState {
  date: string; // YYYY-MM (current month)
  count: number;
  limit?: number;
  bonusCredits?: number;
  bonusExpiresAt?: number | null;
}

export interface AppSettings {
  theme: ThemeMode;
  language: LanguageMode;
  defaultModel: ModelTier;
  autoSpeak: boolean;
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  userName: string;
  selectedVoiceId?: string;
}

export interface UserLocationInfo {
  city?: string;
  state?: string;
  country?: string;
  countryCode?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  source: 'gps' | 'ip' | 'manual';
  updatedAt?: number;
}

export interface ClientContextPayload {
  timezone: string;
  localIso: string;
  locale: string;
  location?: UserLocationInfo | null;
}

export const FREE_MONTHLY_LIMIT = 1000;
export const FREE_DAILY_LIMIT = FREE_MONTHLY_LIMIT;
export const CREDIT_COSTS = {
  chat: 1,
  image: 10,
  song: 20,
  video: 50,
  website: 100,
} as const;
export const MAX_VIDEO_DURATION_SEC = 30;

export const GATEWAY_AGENT_MODES: Array<{
  id: 'auto' | 'auto:fast' | 'auto:smart' | 'fusion';
  label: string;
  tagline: string;
}> = [
  {
    id: 'auto:fast',
    label: 'Agent Fast',
    tagline: 'Instant multi-model fast router',
  },
  {
    id: 'auto',
    label: 'Agent Auto',
    tagline: 'Balanced FreeLLMAPI model pool',
  },
  {
    id: 'auto:smart',
    label: 'Agent Smart',
    tagline: 'Deep reasoning across flagship models',
  },
  {
    id: 'fusion',
    label: 'Multi-Agent Fusion',
    tagline: 'Cross-model consensus from agent pool',
  },
];

export const CREATION_GEM_IDS = {
  image: 'studio_image',
  video: 'studio_video',
  song: 'studio_song',
  website: 'builder_site',
  notes: 'notes_pdf',
  toolbox: 'toolbox_result',
} as const;

export type CreationKind = keyof typeof CREATION_GEM_IDS;

export interface SavedCreationPayload {
  kind: CreationKind;
  title: string;
  prompt: string;
  summary: string;
  websiteHtml?: string;
  liveUrl?: string;
  imageDataUrl?: string;
}

export const MODEL_OPTIONS: Array<{
  id: ModelTier;
  label: string;
  tagline: string;
  badge?: string;
  proOnly?: boolean;
  ownerOnly?: boolean;
}> = [
  {
    id: 'flash',
    label: 'Flash',
    tagline: 'Normal everyday speed & clear helpful answers',
  },
  {
    id: 'lite',
    label: 'Lite',
    tagline: 'More power & sharper detail than Flash',
  },
  {
    id: 'thinking',
    label: 'Pro',
    tagline: 'Stronger & faster than both Flash and Lite',
    badge: 'Pro',
    proOnly: true,
  },
  {
    id: 'ultra',
    label: 'EVARADO Ultra',
    tagline: 'Unmatched speed & power — fastest flagship',
    badge: 'Owner',
    ownerOnly: true,
  },
];
