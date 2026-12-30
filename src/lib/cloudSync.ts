import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { consumePendingSignupDetails, db, handleFirestoreError, OperationType } from './firebase';
import { ChatMessage, Conversation, GemPersona, ModelTier, PlanTier } from './types';

export interface MediaDraftRecord {
  id: string;
  mediaType: 'image' | 'video';
  prompt: string;
  enhancedPrompt: string;
  style: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3';
  createdAt: number;
}

export interface CloudUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  plan: PlanTier;
}

const GEM_ACCENTS: Record<GemPersona['iconKey'], string> = {
  spark: 'text-[#1a73e8] dark:text-[#f4f4f5]',
  code: 'text-[#0b57d0] dark:text-[#e4e4e7]',
  book: 'text-[#188038] dark:text-[#81c995]',
  pen: 'text-[#b06000] dark:text-[#fdd663]',
  globe: 'text-[#7627bb] dark:text-[#d7aefb]',
  briefcase: 'text-[#c5221f] dark:text-[#f28b82]',
};

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned || `id_${Date.now().toString(36)}`;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

const IMG_MARKER_RE = /\n*\[\[CHANAKYA_IMG:(\{[\s\S]*?\})\]\]\s*$/;

interface PersistedImageMeta {
  url: string;
  title?: string;
  ratio?: string;
  provider?: 'hd-photo' | 'vector';
  enhancedPrompt?: string;
}

function serializeMessageText(message: ChatMessage): string {
  const baseText = (message.text || '').trim();
  const img = message.generatedImage;
  if (!img) return baseText.slice(0, 20000);
  const safeUrl =
    img.url && /^(?:https?:\/\/|\/api\/media\/generated\/)/.test(img.url)
      ? img.url
      : img.dataUrl && /^(?:https?:\/\/|\/api\/media\/generated\/)/.test(img.dataUrl)
        ? img.dataUrl
        : '';
  if (!safeUrl) return baseText.slice(0, 20000);
  const meta: PersistedImageMeta = {
    url: safeUrl,
    ...(img.title ? { title: img.title.slice(0, 80) } : {}),
    ...(img.ratio ? { ratio: img.ratio.slice(0, 10) } : {}),
    ...(img.provider ? { provider: img.provider } : {}),
    ...(img.enhancedPrompt ? { enhancedPrompt: img.enhancedPrompt.slice(0, 600) } : {}),
  };
  const marker = `\n\n[[CHANAKYA_IMG:${JSON.stringify(meta)}]]`;
  const maxBase = Math.max(0, 20000 - marker.length);
  return `${baseText.slice(0, maxBase)}${marker}`;
}

function parseMessageContent(rawText: string): {
  text: string;
  generatedImage?: ChatMessage['generatedImage'];
} {
  if (!rawText) return { text: '' };
  const match = rawText.match(IMG_MARKER_RE);
  if (!match) return { text: rawText };
  try {
    const meta = JSON.parse(match[1]) as PersistedImageMeta;
    const safeUrl =
      typeof meta.url === 'string' && /^(?:https?:\/\/|\/api\/media\/generated\/)/.test(meta.url)
        ? meta.url
        : '';
    if (!safeUrl) return { text: rawText.replace(IMG_MARKER_RE, '').trim() };
    return {
      text: rawText.replace(IMG_MARKER_RE, '').trim(),
      generatedImage: {
        dataUrl: safeUrl,
        url: safeUrl,
        title: meta.title || 'EVARADO Artwork',
        ...(meta.ratio ? { ratio: meta.ratio } : {}),
        ...(meta.provider ? { provider: meta.provider } : {}),
        ...(meta.enhancedPrompt ? { enhancedPrompt: meta.enhancedPrompt } : {}),
      },
    };
  } catch {
    return { text: rawText.replace(IMG_MARKER_RE, '').trim() };
  }
}

export async function upsertUserProfile(
  user: User,
  isOwnerAccount = false
): Promise<CloudUserProfile> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');

  try {
    const snap = await getDoc(ref);
    const pending = consumePendingSignupDetails();
    const displayName = (pending?.fullName || user.displayName || 'EVARADO User').slice(0, 100);
    const photoURL = (user.photoURL || '').slice(0, 600);
    const email = (user.email || '').slice(0, 254);
    const country = pending?.country?.trim().slice(0, 64) || '';
    const phone = pending?.phone?.trim().slice(0, 24) || '';
    const authoritativeInitialPlan: PlanTier = isOwnerAccount ? 'pro' : 'free';

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        ...(country ? { country } : {}),
        ...(phone ? { phone } : {}),
        plan: authoritativeInitialPlan,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { uid: user.uid, email, displayName, photoURL, plan: authoritativeInitialPlan };
    }

    const existingData = snap.data() as Record<string, unknown>;
    const nextPhoto = photoURL || (typeof existingData.photoURL === 'string' ? existingData.photoURL : '');
    const patch: Record<string, unknown> = {};
    if (existingData.displayName !== displayName) patch.displayName = displayName;
    if (nextPhoto && existingData.photoURL !== nextPhoto) patch.photoURL = nextPhoto;
    if (country && !existingData.country) patch.country = country;
    if (phone && !existingData.phone) patch.phone = phone;

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = serverTimestamp();
      await updateDoc(ref, patch);
    }

    return {
      uid: user.uid,
      email: typeof existingData.email === 'string' ? existingData.email : email,
      displayName,
      photoURL: nextPhoto || undefined,
      // Never promote from stale Firestore profile cache; server /api/usage validates Razorpay buyers
      plan: isOwnerAccount ? 'pro' : 'free',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPlanCloud(uid: string, plan: PlanTier): Promise<void> {
  const path = `users/${uid}/private/profile`;
  const ref = doc(db, 'users', uid, 'private', 'profile');
  try {
    await updateDoc(ref, {
      plan,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserConversations(uid: string): Promise<Conversation[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const tier = data.modelTier;
        const modelTier: ModelTier =
          tier === 'lite' || tier === 'flash' || tier === 'thinking' || tier === 'ultra'
            ? tier
            : 'flash';
        return {
          id: d.id,
          title: typeof data.title === 'string' ? data.title : 'New chat',
          gemId: typeof data.gemId === 'string' ? data.gemId : 'general',
          modelTier,
          pinned: Boolean(data.pinned),
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
          messages: [],
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchConversationMessages(
  uid: string,
  conversationId: string
): Promise<ChatMessage[]> {
  const safeConvId = sanitizeId(conversationId);
  const path = `users/${uid}/conversations/${safeConvId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', safeConvId, 'messages'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const tier = data.modelTier;
        const modelTier: ModelTier | undefined =
          tier === 'lite' || tier === 'flash' || tier === 'thinking' || tier === 'ultra'
            ? tier
            : undefined;
        const rawText = typeof data.text === 'string' ? data.text : '';
        const parsed = parseMessageContent(rawText);
        return {
          id: d.id,
          role: (data.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
          text: parsed.text,
          createdAt: toMillis(data.createdAt),
          ...(modelTier ? { modelTier } : {}),
          ...(parsed.generatedImage ? { generatedImage: parsed.generatedImage } : {}),
        };
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createConversationCloud(
  uid: string,
  conv: Omit<Conversation, 'messages'>
): Promise<void> {
  const safeId = sanitizeId(conv.id);
  const path = `users/${uid}/conversations/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'conversations', safeId), {
      ownerId: uid,
      title: (conv.title || 'New chat').slice(0, 120),
      gemId: (conv.gemId || 'general').slice(0, 64),
      modelTier: conv.modelTier,
      pinned: Boolean(conv.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateConversationTitleCloud(
  uid: string,
  conversationId: string,
  title: string
): Promise<void> {
  const safeId = sanitizeId(conversationId);
  const path = `users/${uid}/conversations/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', safeId), {
      title: (title || 'New chat').slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateConversationPinCloud(
  uid: string,
  conversationId: string,
  pinned: boolean
): Promise<void> {
  const safeId = sanitizeId(conversationId);
  const path = `users/${uid}/conversations/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', safeId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function touchConversationCloud(
  uid: string,
  conversationId: string,
  modelTier?: ModelTier
): Promise<void> {
  const safeId = sanitizeId(conversationId);
  const path = `users/${uid}/conversations/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', safeId), {
      ...(modelTier ? { modelTier } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveChatMessageCloud(
  uid: string,
  conversationId: string,
  message: ChatMessage
): Promise<void> {
  const safeConvId = sanitizeId(conversationId);
  const safeMsgId = sanitizeId(message.id);
  const path = `users/${uid}/conversations/${safeConvId}/messages/${safeMsgId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'conversations', safeConvId, 'messages', safeMsgId), {
      ownerId: uid,
      role: message.role,
      text: serializeMessageText(message),
      ...(message.modelTier ? { modelTier: message.modelTier } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteChatMessagesCloud(
  uid: string,
  conversationId: string,
  messageIds: string[]
): Promise<void> {
  if (!messageIds.length) return;
  const safeConvId = sanitizeId(conversationId);
  try {
    await Promise.all(
      messageIds.map((id) =>
        deleteDoc(doc(db, 'users', uid, 'conversations', safeConvId, 'messages', sanitizeId(id))).catch(
          () => {}
        )
      )
    );
  } catch {
    // non-fatal cleanup error
  }
}

export async function deleteConversationCloud(
  uid: string,
  conversationId: string
): Promise<void> {
  const safeConvId = sanitizeId(conversationId);
  const path = `users/${uid}/conversations/${safeConvId}`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', safeConvId, 'messages'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const msgs = await getDocs(q);
    await Promise.all(msgs.docs.map((d) => deleteDoc(d.ref)));
    await deleteDoc(doc(db, 'users', uid, 'conversations', safeConvId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCustomGemsCloud(uid: string): Promise<GemPersona[]> {
  const path = `users/${uid}/gems`;
  try {
    const q = query(
      collection(db, 'users', uid, 'gems'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawIcon = String(data.iconKey || 'spark');
      const iconKey: GemPersona['iconKey'] =
        rawIcon === 'code' ||
        rawIcon === 'book' ||
        rawIcon === 'pen' ||
        rawIcon === 'globe' ||
        rawIcon === 'briefcase'
          ? rawIcon
          : 'spark';
      const name = typeof data.name === 'string' ? data.name : 'Custom Gem';
      return {
        id: d.id,
        name,
        shortDesc: typeof data.shortDesc === 'string' ? data.shortDesc : '',
        systemInstruction: typeof data.systemInstruction === 'string' ? data.systemInstruction : '',
        iconKey,
        accentClass: GEM_ACCENTS[iconKey],
        isCustom: true,
        starters: [
          `Help me brainstorm ideas as ${name}`,
          `Give me a quick step-by-step plan`,
          `Review my draft and make it sharper`,
          `Explain this concept clearly`,
        ],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCustomGemCloud(uid: string, gem: GemPersona): Promise<void> {
  const safeId = sanitizeId(gem.id);
  const path = `users/${uid}/gems/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'gems', safeId), {
      ownerId: uid,
      name: (gem.name || 'Custom Gem').slice(0, 60),
      shortDesc: (gem.shortDesc || '').slice(0, 160),
      systemInstruction: (gem.systemInstruction || '').slice(0, 4000),
      iconKey: gem.iconKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCustomGemCloud(uid: string, gemId: string): Promise<void> {
  const safeId = sanitizeId(gemId);
  const path = `users/${uid}/gems/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'gems', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchMediaDraftsCloud(uid: string): Promise<MediaDraftRecord[]> {
  const path = `users/${uid}/mediaDrafts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'mediaDrafts'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawRatio = String(data.aspectRatio || '16:9');
        const aspectRatio: MediaDraftRecord['aspectRatio'] =
          rawRatio === '1:1' || rawRatio === '16:9' || rawRatio === '9:16' || rawRatio === '4:3'
            ? rawRatio
            : '16:9';
        return {
          id: d.id,
          mediaType: (data.mediaType === 'video' ? 'video' : 'image') as 'image' | 'video',
          prompt: typeof data.prompt === 'string' ? data.prompt : '',
          enhancedPrompt: typeof data.enhancedPrompt === 'string' ? data.enhancedPrompt : '',
          style: typeof data.style === 'string' ? data.style : 'Cinematic',
          aspectRatio,
          createdAt: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMediaDraftCloud(
  uid: string,
  draft: Omit<MediaDraftRecord, 'createdAt'>
): Promise<void> {
  const safeId = sanitizeId(draft.id);
  const path = `users/${uid}/mediaDrafts/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'mediaDrafts', safeId), {
      ownerId: uid,
      mediaType: draft.mediaType,
      prompt: draft.prompt.slice(0, 1000),
      enhancedPrompt: draft.enhancedPrompt.slice(0, 3000),
      style: draft.style.slice(0, 40),
      aspectRatio: draft.aspectRatio,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMediaDraftCloud(uid: string, draftId: string): Promise<void> {
  const safeId = sanitizeId(draftId);
  const path = `users/${uid}/mediaDrafts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mediaDrafts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
