import net from 'node:net';

export interface FreeLlmGatewayConfig {
  configured: boolean;
  hasKey: boolean;
  hasBaseUrl: boolean;
  baseUrl: string | null;
}

export interface FreeLlmModelInfo {
  id: string;
  ownedBy?: string;
}

export interface FreeLlmCatalog {
  configured: boolean;
  online: boolean;
  agents: Array<{ id: string; label: string; description: string }>;
  models: FreeLlmModelInfo[];
}

const DEFAULT_AGENT_MODES: FreeLlmCatalog['agents'] = [
  { id: 'auto:fast', label: 'Agent Fast', description: 'Low-latency fast multi-model routing' },
  { id: 'auto', label: 'Agent Auto', description: 'Automatic best-fit router across available models' },
  { id: 'auto:smart', label: 'Agent Smart', description: 'Deep reasoning multi-model pool' },
  { id: 'fusion', label: 'Multi-Agent Fusion', description: 'Cross-checks & synthesizes multiple models' },
];

const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._:/-]{2,120}$/;

function cleanSecretValue(raw?: string): string {
  return (raw || '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}

function isBlockedGatewayHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host === '0.0.0.0' ||
    host === '::'
  ) {
    return true;
  }
  const ipVer = net.isIP(host);
  if (ipVer === 4) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 169 && parts[1] === 254) return true; // Cloud metadata IP
    if (parts[0] === 0) return true;
  }
  if (ipVer === 6) {
    if (host.startsWith('fe80:')) return true; // IPv6 link-local
  }
  return false;
}

function isBlockedRemoteMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return true;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (isBlockedGatewayHost(host)) return true;
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return true;
    }
    const ipVer = net.isIP(host);
    if (ipVer === 4) {
      const [a, b] = host.split('.').map(Number);
      if (a === 127 || a === 10) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
    }
    if (ipVer === 6 && (host === '::1' || host.startsWith('fc') || host.startsWith('fd'))) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function normalizeGatewayBaseUrl(rawUrl: string): string | null {
  const cleaned = cleanSecretValue(rawUrl);
  if (!cleaned || cleaned.length > 350) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isBlockedGatewayHost(parsed.hostname)) return null;
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname || pathname === '/') {
      pathname = '/v1';
    } else if (!/\/v\d+$/i.test(pathname)) {
      pathname = `${pathname}/v1`;
    }
    return `${parsed.origin}${pathname}`;
  } catch {
    return null;
  }
}

export function getFreeLlmConfig(): FreeLlmGatewayConfig & { apiKey: string | null } {
  const apiKey = cleanSecretValue(process.env.FREELLMAPI_API_KEY);
  const rawBaseUrl = cleanSecretValue(process.env.FREELLMAPI_BASE_URL);
  const baseUrl = rawBaseUrl ? normalizeGatewayBaseUrl(rawBaseUrl) : null;
  return {
    configured: Boolean(apiKey && baseUrl),
    hasKey: Boolean(apiKey),
    hasBaseUrl: Boolean(baseUrl),
    baseUrl,
    apiKey: apiKey || null,
  };
}

export function isFreeLlmConfigured(): boolean {
  return getFreeLlmConfig().configured;
}

export function sanitizeGatewayModelId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_MODEL_ID_RE.test(trimmed)) return undefined;
  return trimmed;
}

export function mapTierToFreeLlmModel(
  tier: 'lite' | 'flash' | 'thinking' | 'ultra',
  explicitModel?: string
): string {
  const safeExplicit = sanitizeGatewayModelId(explicitModel);
  if (safeExplicit) return safeExplicit;
  switch (tier) {
    case 'ultra':
      return 'fusion';
    case 'thinking':
      return 'auto:smart';
    case 'lite':
      return 'auto';
    case 'flash':
    default:
      return 'auto:fast';
  }
}

let cachedModels: { expiresAt: number; payload: FreeLlmCatalog } | null = null;

export async function fetchFreeLlmModels(forceRefresh = false): Promise<FreeLlmCatalog> {
  const cfg = getFreeLlmConfig();
  if (!cfg.configured || !cfg.baseUrl || !cfg.apiKey) {
    return {
      configured: false,
      online: false,
      agents: DEFAULT_AGENT_MODES,
      models: [],
    };
  }

  const now = Date.now();
  if (!forceRefresh && cachedModels && cachedModels.expiresAt > now) {
    return cachedModels.payload;
  }

  try {
    const resp = await fetch(`${cfg.baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });

    if (!resp.ok) {
      const payload: FreeLlmCatalog = {
        configured: true,
        online: false,
        agents: DEFAULT_AGENT_MODES,
        models: [],
      };
      cachedModels = { expiresAt: now + 20_000, payload };
      return payload;
    }

    const json = (await resp.json().catch(() => ({}))) as {
      data?: Array<{ id?: unknown; owned_by?: unknown }>;
    };
    const models: FreeLlmModelInfo[] = Array.isArray(json.data)
      ? json.data
          .filter((item) => typeof item?.id === 'string' && SAFE_MODEL_ID_RE.test(item.id))
          .slice(0, 60)
          .map((item) => ({
            id: String(item.id),
            ...(typeof item.owned_by === 'string' ? { ownedBy: item.owned_by.slice(0, 48) } : {}),
          }))
      : [];

    const payload: FreeLlmCatalog = {
      configured: true,
      online: true,
      agents: DEFAULT_AGENT_MODES,
      models,
    };
    cachedModels = { expiresAt: now + 60_000, payload };
    return payload;
  } catch {
    const payload: FreeLlmCatalog = {
      configured: true,
      online: false,
      agents: DEFAULT_AGENT_MODES,
      models: [],
    };
    cachedModels = { expiresAt: now + 15_000, payload };
    return payload;
  }
}

export interface OpenAiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function generateFreeLlmText(params: {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  timeoutMs?: number;
  temperature?: number;
}): Promise<string> {
  const cfg = getFreeLlmConfig();
  if (!cfg.configured || !cfg.baseUrl || !cfg.apiKey) {
    throw new Error('FreeLLMAPI gateway is not configured.');
  }

  const messages: OpenAiChatMessage[] = [];
  if (params.systemInstruction?.trim()) {
    messages.push({ role: 'system', content: params.systemInstruction.trim() });
  }
  messages.push({ role: 'user', content: params.prompt });

  const model = sanitizeGatewayModelId(params.model) || 'auto';
  const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      ...(typeof params.temperature === 'number' ? { temperature: params.temperature } : {}),
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 60_000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`FreeLLMAPI HTTP ${resp.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('FreeLLMAPI returned an empty completion.');
  }
  return content;
}

export async function streamFreeLlmChat(params: {
  messages: OpenAiChatMessage[];
  model?: string;
  onDelta: (chunk: string) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<string> {
  const cfg = getFreeLlmConfig();
  if (!cfg.configured || !cfg.baseUrl || !cfg.apiKey) {
    throw new Error('FreeLLMAPI gateway is not configured.');
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), params.timeoutMs ?? 90_000);
  const onParentAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onParentAbort, { once: true });

  const model = sanitizeGatewayModelId(params.model) || 'auto';

  try {
    const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({
        model,
        messages: params.messages,
        stream: true,
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`FreeLLMAPI HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.body || contentType.includes('application/json')) {
      const json = (await resp.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      };
      const text = typeof json?.choices?.[0]?.message?.content === 'string' ? json.choices[0].message.content : '';
      if (!text) {
        throw new Error('FreeLLMAPI returned an empty completion.');
      }
      params.onDelta(text);
      return text;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';

    const handleSseLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{
            delta?: { content?: unknown };
            message?: { content?: unknown };
          }>;
        };
        const deltaText =
          typeof parsed?.choices?.[0]?.delta?.content === 'string'
            ? parsed.choices[0].delta.content
            : typeof parsed?.choices?.[0]?.message?.content === 'string'
              ? parsed.choices[0].message.content
              : '';
        if (deltaText) {
          full += deltaText;
          params.onDelta(deltaText);
        }
      } catch {
        // Ignore partial non-JSON comments/keep-alives
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        handleSseLine(line);
      }
    }

    if (buffer.trim()) {
      handleSseLine(buffer);
    }

    return full;
  } finally {
    clearTimeout(timeoutHandle);
    params.signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function generateFreeLlmImage(params: {
  prompt: string;
  width: number;
  height: number;
  model?: string;
}): Promise<{ buffer: Buffer; ext: 'png' | 'jpg' } | null> {
  const cfg = getFreeLlmConfig();
  if (!cfg.configured || !cfg.baseUrl || !cfg.apiKey) return null;

  const size = `${params.width}x${params.height}`;
  const model = sanitizeGatewayModelId(params.model);

  try {
    const resp = await fetch(`${cfg.baseUrl}/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        prompt: params.prompt,
        n: 1,
        size,
        response_format: 'b64_json',
        ...(model ? { model } : {}),
      }),
      signal: AbortSignal.timeout(40_000),
    });

    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => ({}))) as {
      data?: Array<{ b64_json?: unknown; url?: unknown }>;
    };
    const item = json?.data?.[0];
    if (!item) return null;

    if (typeof item.b64_json === 'string' && item.b64_json.length > 500) {
      const cleanB64 = item.b64_json.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, '');
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length > 1024) {
        const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
        return { buffer: buf, ext: isPng ? 'png' : 'jpg' };
      }
    }

    if (typeof item.url === 'string' && !isBlockedRemoteMediaUrl(item.url)) {
      const mediaResp = await fetch(item.url, { signal: AbortSignal.timeout(20_000) });
      const ct = (mediaResp.headers.get('content-type') || '').toLowerCase();
      if (mediaResp.ok && ct.startsWith('image/')) {
        const arrBuf = await mediaResp.arrayBuffer();
        if (arrBuf.byteLength > 1024 && arrBuf.byteLength <= 15 * 1024 * 1024) {
          return {
            buffer: Buffer.from(arrBuf),
            ext: ct.includes('png') ? 'png' : 'jpg',
          };
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateFreeLlmVideo(params: {
  prompt: string;
  durationSec: number;
  aspectRatio: string;
  model?: string;
}): Promise<{ buffer: Buffer; ext: 'mp4' | 'webm'; mimeType: string } | null> {
  const cfg = getFreeLlmConfig();
  if (!cfg.configured || !cfg.baseUrl || !cfg.apiKey) return null;

  const model = sanitizeGatewayModelId(params.model);
  const safeDuration = Math.min(30, Math.max(1, Math.round(params.durationSec)));

  const extractVideoBuffer = async (payload: Record<string, unknown>) => {
    const dataArr = Array.isArray(payload.data) ? (payload.data as Array<Record<string, unknown>>) : [];
    const first = dataArr[0] || payload;
    const rawB64 =
      typeof first.b64_json === 'string'
        ? first.b64_json
        : typeof first.video_base64 === 'string'
          ? first.video_base64
          : typeof payload.b64_json === 'string'
            ? payload.b64_json
            : '';

    if (rawB64 && rawB64.length > 2000) {
      const isWebm = /^data:video\/webm/i.test(rawB64);
      const cleaned = rawB64.replace(/^data:video\/[a-zA-Z0-9+.-]+;base64,/i, '');
      const buf = Buffer.from(cleaned, 'base64');
      if (buf.length > 4096 && buf.length <= 60 * 1024 * 1024) {
        return {
          buffer: buf,
          ext: isWebm ? ('webm' as const) : ('mp4' as const),
          mimeType: isWebm ? 'video/webm' : 'video/mp4',
        };
      }
    }

    const remoteUrl =
      typeof first.url === 'string'
        ? first.url
        : typeof first.video_url === 'string'
          ? first.video_url
          : typeof payload.url === 'string'
            ? payload.url
            : typeof payload.video_url === 'string'
              ? payload.video_url
              : '';

    if (remoteUrl && !isBlockedRemoteMediaUrl(remoteUrl)) {
      const mediaResp = await fetch(remoteUrl, { signal: AbortSignal.timeout(40_000) });
      const ct = (mediaResp.headers.get('content-type') || '').toLowerCase();
      if (mediaResp.ok && (ct.startsWith('video/') || ct === 'application/octet-stream')) {
        const arrBuf = await mediaResp.arrayBuffer();
        if (arrBuf.byteLength > 4096 && arrBuf.byteLength <= 60 * 1024 * 1024) {
          const isWebm = ct.includes('webm') || remoteUrl.toLowerCase().includes('.webm');
          return {
            buffer: Buffer.from(arrBuf),
            ext: isWebm ? ('webm' as const) : ('mp4' as const),
            mimeType: isWebm ? 'video/webm' : 'video/mp4',
          };
        }
      }
    }

    return null;
  };

  try {
    const resp = await fetch(`${cfg.baseUrl}/videos/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        prompt: params.prompt,
        duration: safeDuration,
        aspect_ratio: params.aspectRatio,
        ...(model ? { model } : {}),
      }),
      signal: AbortSignal.timeout(75_000),
    });

    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct.startsWith('video/')) {
      const arrBuf = await resp.arrayBuffer();
      if (arrBuf.byteLength > 4096 && arrBuf.byteLength <= 60 * 1024 * 1024) {
        const isWebm = ct.includes('webm');
        return {
          buffer: Buffer.from(arrBuf),
          ext: isWebm ? 'webm' : 'mp4',
          mimeType: isWebm ? 'video/webm' : 'video/mp4',
        };
      }
      return null;
    }

    const initialJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    const immediate = await extractVideoBuffer(initialJson);
    if (immediate) return immediate;

    // Handle queued/async FreeLLMAPI video generation polling if job ID returned
    const jobId = typeof initialJson.id === 'string' && SAFE_MODEL_ID_RE.test(initialJson.id)
      ? initialJson.id
      : '';
    if (!jobId) return null;

    const deadline = Date.now() + 55_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2500));
      const pollResp = await fetch(`${cfg.baseUrl}/videos/generations/${encodeURIComponent(jobId)}`, {
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!pollResp.ok) break;
      const pollJson = (await pollResp.json().catch(() => ({}))) as Record<string, unknown>;
      const status = typeof pollJson.status === 'string' ? pollJson.status.toLowerCase() : '';
      if (status === 'failed' || status === 'error' || status === 'cancelled') {
        return null;
      }
      const ready = await extractVideoBuffer(pollJson);
      if (ready) return ready;
    }
  } catch {
    return null;
  }

  return null;
}
