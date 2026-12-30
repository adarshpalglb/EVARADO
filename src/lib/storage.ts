import { AppSettings, Conversation, GemPersona, UsageState } from './types';

const KEYS = {
  conversations: 'lumina_conversations_v1',
  settings: 'lumina_settings_v1',
  customGems: 'lumina_custom_gems_v1',
  usage: 'lumina_usage_v1',
} as const;

export function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`; // Monthly YYYY-MM key
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  language: 'auto',
  defaultModel: 'flash',
  autoSpeak: false,
  plan: 'free',
  billingCycle: 'annual',
  userName: '',
  selectedVoiceId: 'aarav',
};

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(KEYS.conversations);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((c: Conversation) => ({
      ...c,
      messages: Array.isArray(c.messages)
        ? c.messages.map((m) => ({
            ...m,
            isGeneratingImage: false,
            justGenerated: false,
          }))
        : [],
    }));
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    // Strip large binary/preview blobs and transient UI animation flags
    const safe = conversations.slice(0, 80).map((c) => ({
      ...c,
      messages: c.messages.map((m) => {
        const rest = { ...m };
        delete rest.isGeneratingImage;
        delete rest.imageRatioHint;
        delete rest.justGenerated;
        return {
          ...rest,
          attachments: m.attachments?.map((a) => ({
            id: a.id,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
          })),
        };
      }),
    }));
    localStorage.setItem(KEYS.conversations, JSON.stringify(safe));
  } catch {
    // Ignore storage quota exceptions gracefully
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.settings);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw), plan: 'free' };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(KEYS.settings, JSON.stringify({ ...settings, plan: 'free' }));
    localStorage.setItem('lumina_theme', settings.theme);
  } catch {
    // ignore
  }
}

export function loadCustomGems(): GemPersona[] {
  try {
    const raw = localStorage.getItem(KEYS.customGems);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomGems(gems: GemPersona[]): void {
  try {
    localStorage.setItem(KEYS.customGems, JSON.stringify(gems));
  } catch {
    // ignore
  }
}

export function loadUsage(): UsageState {
  const today = todayKey();
  try {
    const raw = localStorage.getItem(KEYS.usage);
    if (!raw) return { date: today, count: 0 };
    const parsed = JSON.parse(raw) as UsageState;
    if (!parsed || parsed.date !== today) {
      return { date: today, count: 0 };
    }
    return { date: today, count: Number(parsed.count) || 0 };
  } catch {
    return { date: today, count: 0 };
  }
}

export function incrementUsage(current: UsageState, cost = 1): UsageState {
  const month = todayKey();
  const safeCost = Math.max(1, Math.floor(cost));
  const next: UsageState =
    current.date === month
      ? { ...current, date: month, count: current.count + safeCost }
      : { date: month, count: safeCost };
  try {
    localStorage.setItem(KEYS.usage, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearAllStoredData(): void {
  try {
    Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
