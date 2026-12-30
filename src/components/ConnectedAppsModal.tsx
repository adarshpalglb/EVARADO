import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Instagram,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  auth,
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
} from '../lib/firebase';

export type ConnectedTab = 'gmail' | 'calendar' | 'drive' | 'social';

interface ConnectedAppsModalProps {
  open: boolean;
  initialTab?: ConnectedTab;
  onClose: () => void;
  user: User | null;
  onShowToast: (msg: string) => void;
  onOpenScriptStudio: () => void;
  onOpenCreateStudio: () => void;
}

interface GmailMessageItem {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  summary?: string;
}

interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
}

type PendingConfirmAction =
  | {
      kind: 'send_email';
      to: string;
      subject: string;
      body: string;
    }
  | {
      kind: 'create_event';
      title: string;
      startIso: string;
      endIso: string;
      location: string;
      description: string;
    }
  | {
      kind: 'delete_event';
      eventId: string;
      title: string;
    };

function safeHttpsUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function formatMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.folder') return 'Folder';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'Image';
  if (mimeType.startsWith('video/')) return 'Video';
  return 'File';
}

function formatFileSize(sizeStr?: string): string {
  const n = Number(sizeStr);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTime(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (isDateOnly) {
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function toDefaultDateTimeLocal(offsetHours: number): string {
  const d = new Date(Date.now() + offsetHours * 3600 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

const GoogleSignInButton: React.FC<{ onClick: () => void; loading: boolean }> = ({
  onClick,
  loading,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={loading}
    className="inline-flex min-h-[44px] items-center justify-center gap-3 rounded-full border border-[#747775]/40 bg-white px-5 py-2.5 text-sm font-medium text-[#1f1f1f] shadow-sm transition-colors hover:bg-[#f7f8fa] disabled:opacity-60 dark:border-white/20 dark:bg-black dark:text-[#f4f4f5] dark:hover:bg-[#222225]"
  >
    {loading ? (
      <Loader2 className="h-4.5 w-4.5 animate-spin text-[#1a73e8]" />
    ) : (
      <svg
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="h-4.5 w-4.5 shrink-0"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
    )}
    <span>{loading ? 'Connecting...' : 'Sign in with Google'}</span>
  </button>
);

export const ConnectedAppsModal: React.FC<ConnectedAppsModalProps> = ({
  open,
  initialTab = 'gmail',
  onClose,
  user,
  onShowToast,
  onOpenScriptStudio,
  onOpenCreateStudio,
}) => {
  const [tab, setTab] = useState<ConnectedTab>(initialTab);
  const [accessToken, setAccessToken] = useState<string | null>(() => getWorkspaceAccessToken());
  const [connecting, setConnecting] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Gmail state
  const [emails, setEmails] = useState<GmailMessageItem[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [summarizingId, setSummarizingId] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');

  // Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [createEventOpen, setCreateEventOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evStart, setEvStart] = useState(() => toDefaultDateTimeLocal(1));
  const [evEnd, setEvEnd] = useState(() => toDefaultDateTimeLocal(2));
  const [evLocation, setEvLocation] = useState('');
  const [evDesc, setEvDesc] = useState('');

  // Drive state
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  // Explicit confirmation modal for any mutating Google Workspace action
  const [pendingAction, setPendingAction] = useState<PendingConfirmAction | null>(null);
  const [executingAction, setExecutingAction] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setAccessToken(getWorkspaceAccessToken());
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!user) {
      clearWorkspaceAccessToken();
      setAccessToken(null);
      setEmails([]);
      setEvents([]);
      setFiles([]);
    }
  }, [user]);

  const handleAuthExpired = useCallback(() => {
    clearWorkspaceAccessToken();
    setAccessToken(null);
    setAuthNotice('Your Google session expired or permission was revoked. Please reconnect.');
  }, []);

  const fetchGmail = useCallback(
    async (tok: string) => {
      setGmailLoading(true);
      setGmailError(null);
      try {
        const listRes = await fetch(
          'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&labelIds=INBOX',
          { headers: { Authorization: `Bearer ${tok}` } }
        );
        if (listRes.status === 401 || listRes.status === 403) {
          handleAuthExpired();
          setGmailError('Reconnect Google to read your Gmail inbox.');
          return;
        }
        if (!listRes.ok) {
          throw new Error('Could not load Gmail messages.');
        }
        const listData = (await listRes.json()) as { messages?: { id: string }[] };
        const ids = (listData.messages || []).slice(0, 10);
        if (ids.length === 0) {
          setEmails([]);
          return;
        }
        const details = await Promise.all(
          ids.map(async (item) => {
            const detailRes = await fetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
                item.id
              )}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
              { headers: { Authorization: `Bearer ${tok}` } }
            );
            if (!detailRes.ok) return null;
            const d = (await detailRes.json()) as {
              id: string;
              snippet?: string;
              payload?: { headers?: { name: string; value: string }[] };
            };
            const headers = d.payload?.headers || [];
            const getHeader = (name: string) =>
              headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
            return {
              id: d.id,
              subject: getHeader('Subject') || '(No subject)',
              from: getHeader('From') || 'Unknown sender',
              date: getHeader('Date'),
              snippet: d.snippet || '',
            } as GmailMessageItem;
          })
        );
        setEmails(details.filter((x): x is GmailMessageItem => x !== null));
      } catch (err) {
        setGmailError(err instanceof Error ? err.message : 'Unable to reach Gmail.');
      } finally {
        setGmailLoading(false);
      }
    },
    [handleAuthExpired]
  );

  const fetchCalendar = useCallback(
    async (tok: string) => {
      setCalLoading(true);
      setCalError(null);
      try {
        const params = new URLSearchParams({
          singleEvents: 'true',
          orderBy: 'startTime',
          timeMin: new Date().toISOString(),
          maxResults: '12',
        });
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
          { headers: { Authorization: `Bearer ${tok}` } }
        );
        if (res.status === 401 || res.status === 403) {
          handleAuthExpired();
          setCalError('Reconnect Google to view your Calendar events.');
          return;
        }
        if (!res.ok) {
          throw new Error('Could not load Calendar events.');
        }
        const data = (await res.json()) as {
          items?: {
            id: string;
            summary?: string;
            location?: string;
            htmlLink?: string;
            start?: { dateTime?: string; date?: string };
            end?: { dateTime?: string; date?: string };
          }[];
        };
        setEvents(
          (data.items || []).map((ev) => ({
            id: ev.id,
            summary: ev.summary || '(Untitled event)',
            start: ev.start?.dateTime || ev.start?.date || '',
            end: ev.end?.dateTime || ev.end?.date || '',
            location: ev.location,
            htmlLink: ev.htmlLink,
          }))
        );
      } catch (err) {
        setCalError(err instanceof Error ? err.message : 'Unable to reach Google Calendar.');
      } finally {
        setCalLoading(false);
      }
    },
    [handleAuthExpired]
  );

  const fetchDrive = useCallback(
    async (tok: string, qText: string) => {
      setDriveLoading(true);
      setDriveError(null);
      try {
        const safeQ = qText.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const driveFilter = safeQ
          ? `trashed = false and name contains '${safeQ}'`
          : 'trashed = false';
        const params = new URLSearchParams({
          pageSize: '15',
          orderBy: 'modifiedTime desc',
          q: driveFilter,
          fields: 'files(id,name,mimeType,modifiedTime,webViewLink,size)',
        });
        const res = await fetch(
          `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
          { headers: { Authorization: `Bearer ${tok}` } }
        );
        if (res.status === 401 || res.status === 403) {
          handleAuthExpired();
          setDriveError('Reconnect Google to browse your Drive files.');
          return;
        }
        if (!res.ok) {
          throw new Error('Could not load Google Drive files.');
        }
        const data = (await res.json()) as { files?: DriveFileItem[] };
        setFiles(data.files || []);
      } catch (err) {
        setDriveError(err instanceof Error ? err.message : 'Unable to reach Google Drive.');
      } finally {
        setDriveLoading(false);
      }
    },
    [handleAuthExpired]
  );

  useEffect(() => {
    if (!open || !accessToken) return;
    if (tab === 'gmail' && emails.length === 0 && !gmailLoading && !gmailError) {
      void fetchGmail(accessToken);
    } else if (tab === 'calendar' && events.length === 0 && !calLoading && !calError) {
      void fetchCalendar(accessToken);
    } else if (tab === 'drive' && files.length === 0 && !driveLoading && !driveError) {
      void fetchDrive(accessToken, driveQuery);
    }
  }, [
    open,
    accessToken,
    tab,
    emails.length,
    events.length,
    files.length,
    gmailLoading,
    calLoading,
    driveLoading,
    gmailError,
    calError,
    driveError,
    driveQuery,
    fetchGmail,
    fetchCalendar,
    fetchDrive,
  ]);

  const handleConnect = async () => {
    setConnecting(true);
    setAuthNotice(null);
    try {
      const res = await connectGoogleWorkspace();
      setAccessToken(res.accessToken);
      setGmailError(null);
      setCalError(null);
      setDriveError(null);
      onShowToast('Google Workspace connected');
      if (tab === 'gmail') void fetchGmail(res.accessToken);
      if (tab === 'calendar') void fetchCalendar(res.accessToken);
      if (tab === 'drive') void fetchDrive(res.accessToken, driveQuery);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthNotice('Connection was cancelled or blocked. Please allow pop-ups and try again.');
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearWorkspaceAccessToken();
    setAccessToken(null);
    setEmails([]);
    setEvents([]);
    setFiles([]);
    setGmailError(null);
    setCalError(null);
    setDriveError(null);
    setAuthNotice(null);
    onShowToast('Disconnected Google Workspace');
  };

  const handleSummarizeEmail = async (msg: GmailMessageItem) => {
    setSummarizingId(msg.id);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const res = await fetch('/api/transform', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          mode: 'bullets',
          text: `Subject: ${msg.subject}\nFrom: ${msg.from}\nPreview: ${msg.snippet}`,
        }),
      });
      const data = (await res.json()) as { result?: string; error?: string };
      if (!res.ok || !data.result) {
        onShowToast(data.error || 'Could not summarize email.');
        return;
      }
      setEmails((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, summary: data.result } : m))
      );
    } catch {
      onShowToast('Network error while summarizing email.');
    } finally {
      setSummarizingId(null);
    }
  };

  const handleQueueSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const to = sanitizeHeaderValue(mailTo);
    const subject = sanitizeHeaderValue(mailSubject);
    const body = mailBody.trim();
    if (!isValidEmail(to)) {
      onShowToast('Enter a valid recipient email address.');
      return;
    }
    if (!subject) {
      onShowToast('Enter an email subject.');
      return;
    }
    if (!body) {
      onShowToast('Write a message before sending.');
      return;
    }
    setPendingAction({ kind: 'send_email', to, subject, body });
  };

  const handleQueueCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const title = evTitle.trim();
    if (!title) {
      onShowToast('Enter an event title.');
      return;
    }
    const startDate = new Date(evStart);
    const endDate = new Date(evEnd);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      onShowToast('Choose valid start and end times.');
      return;
    }
    if (endDate <= startDate) {
      onShowToast('End time must be after start time.');
      return;
    }
    setPendingAction({
      kind: 'create_event',
      title,
      startIso: startDate.toISOString(),
      endIso: endDate.toISOString(),
      location: evLocation.trim(),
      description: evDesc.trim(),
    });
  };

  const executePendingAction = async () => {
    if (!pendingAction || !accessToken) return;
    setExecutingAction(true);
    try {
      if (pendingAction.kind === 'send_email') {
        const rawMessage = [
          `To: ${pendingAction.to}`,
          `Subject: ${pendingAction.subject}`,
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          pendingAction.body,
        ].join('\r\n');
        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ raw: encodeBase64Url(rawMessage) }),
        });
        if (res.status === 401 || res.status === 403) {
          handleAuthExpired();
          onShowToast('Permission expired. Reconnect Google to send email.');
          return;
        }
        if (!res.ok) throw new Error('Failed to send email.');
        setMailTo('');
        setMailSubject('');
        setMailBody('');
        setComposeOpen(false);
        onShowToast('Email sent via Gmail');
      } else if (pendingAction.kind === 'create_event') {
        const res = await fetch(
          'https://www.googleapis.com/calendar/v3/calendars/primary/events',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              summary: pendingAction.title,
              location: pendingAction.location || undefined,
              description: pendingAction.description || undefined,
              start: { dateTime: pendingAction.startIso },
              end: { dateTime: pendingAction.endIso },
            }),
          }
        );
        if (res.status === 401 || res.status === 403) {
          handleAuthExpired();
          onShowToast('Permission expired. Reconnect Google to add events.');
          return;
        }
        if (!res.ok) throw new Error('Failed to create calendar event.');
        setEvTitle('');
        setEvLocation('');
        setEvDesc('');
        setCreateEventOpen(false);
        onShowToast('Event added to Google Calendar');
        void fetchCalendar(accessToken);
      } else if (pendingAction.kind === 'delete_event') {
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
            pendingAction.eventId
          )}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (res.status === 401 || res.status === 403) {
          handleAuthExpired();
          onShowToast('Permission expired. Reconnect Google to delete events.');
          return;
        }
        if (!res.ok) throw new Error('Failed to delete calendar event.');
        setEvents((prev) => prev.filter((e) => e.id !== pendingAction.eventId));
        onShowToast('Event deleted from Google Calendar');
      }
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setExecutingAction(false);
      setPendingAction(null);
    }
  };

  if (!open) return null;

  const isWorkspaceTab = tab === 'gmail' || tab === 'calendar' || tab === 'drive';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connected Apps & Automation Hub"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.08] px-5 py-4 dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold tracking-tight text-[#1f1f1f] dark:text-[#f4f4f5]">
              Connected Apps & Automation
            </h2>
            <p className="mt-0.5 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
              Live Gmail, Calendar & Drive with your permission — plus YouTube & Instagram setup guides
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {accessToken && (
              <button
                type="button"
                onClick={handleDisconnect}
                className="rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#444746] transition-colors hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8] dark:hover:bg-[#2e2e32]"
              >
                Disconnect
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close connected apps"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-black/[0.08] px-4 py-2 dark:border-white/[0.08]">
          {[
            { id: 'gmail' as const, label: 'Gmail', icon: <Mail className="h-4 w-4" /> },
            { id: 'calendar' as const, label: 'Calendar', icon: <Calendar className="h-4 w-4" /> },
            { id: 'drive' as const, label: 'Drive', icon: <HardDrive className="h-4 w-4" /> },
            { id: 'social' as const, label: 'YouTube & Instagram', icon: <Youtube className="h-4 w-4" /> },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#d3e3fd] text-[#041e49] dark:bg-[#27272a] dark:text-[#f4f4f5]'
                    : 'text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.id !== 'social' && accessToken && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#137333] dark:text-[#81c995]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-5">
          {isWorkspaceTab && !accessToken ? (
            <div className="mx-auto flex max-w-md flex-col items-center py-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <h3 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Connect Google Workspace
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
                Allow EVARADO to access your <strong>Gmail</strong>,{' '}
                <strong>Google Calendar</strong>, and <strong>Google Drive</strong> with your
                permission. Sending emails or creating/deleting events always asks for your
                confirmation first.
              </p>
              <div className="mt-4 grid w-full grid-cols-3 gap-2 text-left text-xs">
                <div className="rounded-xl bg-[#f0f4f9] p-3 dark:bg-[#1c1c1f]">
                  <Mail className="mb-1.5 h-4 w-4 text-[#ea4335]" />
                  <div className="font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">Gmail</div>
                  <div className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    Read & send
                  </div>
                </div>
                <div className="rounded-xl bg-[#f0f4f9] p-3 dark:bg-[#1c1c1f]">
                  <Calendar className="mb-1.5 h-4 w-4 text-[#1a73e8]" />
                  <div className="font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">Calendar</div>
                  <div className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    View & schedule
                  </div>
                </div>
                <div className="rounded-xl bg-[#f0f4f9] p-3 dark:bg-[#1c1c1f]">
                  <HardDrive className="mb-1.5 h-4 w-4 text-[#34a853]" />
                  <div className="font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">Drive</div>
                  <div className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    Search & open
                  </div>
                </div>
              </div>
              {authNotice && (
                <div className="mt-4 flex w-full items-start gap-2 rounded-xl bg-[#fce8e6] px-3.5 py-2.5 text-left text-xs text-[#b3261e] dark:bg-[#3c2322] dark:text-[#f28b82]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{authNotice}</span>
                </div>
              )}
              <div className="mt-6">
                <GoogleSignInButton onClick={() => void handleConnect()} loading={connecting} />
              </div>
              <p className="mt-3 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                Access stays strictly in memory for this session and clears when you sign out.
              </p>
            </div>
          ) : null}

          {/* GMAIL TAB */}
          {tab === 'gmail' && accessToken && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Recent Inbox Messages
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void fetchGmail(accessToken)}
                    disabled={gmailLoading}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#f0f4f9] px-3 text-xs font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] disabled:opacity-60 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${gmailLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposeOpen((v) => !v)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#1a73e8] px-3.5 text-xs font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{composeOpen ? 'Hide composer' : 'Compose'}</span>
                  </button>
                </div>
              </div>

              {composeOpen && (
                <form
                  onSubmit={handleQueueSendEmail}
                  className="space-y-3 rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-black"
                >
                  <div className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Send Email via Gmail
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="email"
                      required
                      value={mailTo}
                      onChange={(e) => setMailTo(e.target.value)}
                      placeholder="Recipient email (to@example.com)"
                      className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                    />
                    <input
                      type="text"
                      required
                      value={mailSubject}
                      onChange={(e) => setMailSubject(e.target.value)}
                      placeholder="Subject"
                      className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                    />
                  </div>
                  <textarea
                    rows={4}
                    required
                    value={mailBody}
                    onChange={(e) => setMailBody(e.target.value)}
                    placeholder="Write your message..."
                    className="w-full resize-none rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                      You will confirm before anything is sent.
                    </span>
                    <button
                      type="submit"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1a73e8] px-4 text-xs font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Review & Send</span>
                    </button>
                  </div>
                </form>
              )}

              {gmailError && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-[#fce8e6] px-4 py-3 text-xs text-[#b3261e] dark:bg-[#3c2322] dark:text-[#f28b82]">
                  <span>{gmailError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchGmail(accessToken)}
                    className="font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              {gmailLoading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-20 animate-pulse rounded-2xl bg-[#f0f4f9] dark:bg-[#1c1c1f]"
                    />
                  ))}
                </div>
              ) : emails.length === 0 ? (
                <div className="rounded-2xl bg-[#f0f4f9] py-12 text-center text-sm text-[#5f6368] dark:bg-[#1c1c1f] dark:text-[#a1a1aa]">
                  No recent inbox messages found.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {emails.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                            {msg.subject}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                            {msg.from}
                            {msg.date ? ` · ${formatDateTime(msg.date)}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSummarizeEmail(msg)}
                          disabled={summarizingId === msg.id}
                          className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] font-medium text-[#1a73e8] ring-1 ring-black/[0.08] hover:bg-[#e8f0fe] disabled:opacity-60 dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/10"
                        >
                          {summarizingId === msg.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          <span>AI Summary</span>
                        </button>
                      </div>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#444746] dark:text-[#d4d4d8]">
                        {msg.snippet}
                      </p>
                      {msg.summary && (
                        <div className="mt-2.5 whitespace-pre-wrap rounded-xl bg-white p-3 text-xs leading-relaxed text-[#1f1f1f] ring-1 ring-[#1a73e8]/20 dark:bg-black dark:text-[#f4f4f5] dark:ring-white/[0.25]/25">
                          {msg.summary}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CALENDAR TAB */}
          {tab === 'calendar' && accessToken && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Upcoming Events
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void fetchCalendar(accessToken)}
                    disabled={calLoading}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#f0f4f9] px-3 text-xs font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] disabled:opacity-60 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${calLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateEventOpen((v) => !v)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#1a73e8] px-3.5 text-xs font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{createEventOpen ? 'Cancel' : 'New Event'}</span>
                  </button>
                </div>
              </div>

              {createEventOpen && (
                <form
                  onSubmit={handleQueueCreateEvent}
                  className="space-y-3 rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-black"
                >
                  <div className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Schedule Calendar Event
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      placeholder="Event title"
                      className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                    />
                    <input
                      type="text"
                      value={evLocation}
                      onChange={(e) => setEvLocation(e.target.value)}
                      placeholder="Location (optional)"
                      className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                    />
                    <label className="flex flex-col gap-1 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                      <span>Start</span>
                      <input
                        type="datetime-local"
                        required
                        value={evStart}
                        onChange={(e) => setEvStart(e.target.value)}
                        className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                      <span>End</span>
                      <input
                        type="datetime-local"
                        required
                        value={evEnd}
                        onChange={(e) => setEvEnd(e.target.value)}
                        className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                      />
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    value={evDesc}
                    onChange={(e) => setEvDesc(e.target.value)}
                    placeholder="Description or notes (optional)"
                    className="w-full resize-none rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1a73e8] px-4 text-xs font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                    >
                      <span>Review & Create Event</span>
                    </button>
                  </div>
                </form>
              )}

              {calError && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-[#fce8e6] px-4 py-3 text-xs text-[#b3261e] dark:bg-[#3c2322] dark:text-[#f28b82]">
                  <span>{calError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchCalendar(accessToken)}
                    className="font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              {calLoading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-16 animate-pulse rounded-2xl bg-[#f0f4f9] dark:bg-[#1c1c1f]"
                    />
                  ))}
                </div>
              ) : events.length === 0 ? (
                <div className="rounded-2xl bg-[#f0f4f9] py-12 text-center text-sm text-[#5f6368] dark:bg-[#1c1c1f] dark:text-[#a1a1aa]">
                  No upcoming events on your primary calendar.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {events.map((ev) => {
                    const href = safeHttpsUrl(ev.htmlLink);
                    return (
                      <div
                        key={ev.id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                            {ev.summary}
                          </div>
                          <div className="mt-0.5 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                            {formatDateTime(ev.start)}
                            {ev.location ? ` · ${ev.location}` : ''}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {href && (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Open in Google Calendar"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setPendingAction({
                                kind: 'delete_event',
                                eventId: ev.id,
                                title: ev.summary,
                              })
                            }
                            aria-label="Delete event"
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[#b3261e] hover:bg-[#fce8e6] dark:text-[#f28b82] dark:hover:bg-[#3c2322]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* DRIVE TAB */}
          {tab === 'drive' && accessToken && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void fetchDrive(accessToken, driveQuery);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368] dark:text-[#a1a1aa]" />
                  <input
                    type="text"
                    value={driveQuery}
                    onChange={(e) => setDriveQuery(e.target.value)}
                    placeholder="Search your Google Drive files..."
                    className="w-full rounded-full border border-black/10 bg-[#f8fafd] py-2 pl-9 pr-4 text-sm text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={driveLoading}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1a73e8] px-4 text-xs font-medium text-white hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black"
                >
                  Search
                </button>
              </form>

              {driveError && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-[#fce8e6] px-4 py-3 text-xs text-[#b3261e] dark:bg-[#3c2322] dark:text-[#f28b82]">
                  <span>{driveError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchDrive(accessToken, driveQuery)}
                    className="font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              {driveLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-14 animate-pulse rounded-2xl bg-[#f0f4f9] dark:bg-[#1c1c1f]"
                    />
                  ))}
                </div>
              ) : files.length === 0 ? (
                <div className="rounded-2xl bg-[#f0f4f9] py-12 text-center text-sm text-[#5f6368] dark:bg-[#1c1c1f] dark:text-[#a1a1aa]">
                  No matching files found in your Google Drive.
                </div>
              ) : (
                <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.06] dark:divide-white/[0.08] dark:border-white/[0.08]">
                  {files.map((file) => {
                    const href = safeHttpsUrl(file.webViewLink);
                    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                    const sizeLabel = formatFileSize(file.size);
                    return (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-3 bg-[#f8fafd] px-4 py-3 dark:bg-[#1c1c1f]/50"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {isFolder ? (
                            <FolderOpen className="h-4.5 w-4.5 shrink-0 text-[#fbbc04]" />
                          ) : (
                            <FileText className="h-4.5 w-4.5 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                          )}
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                              {file.name}
                            </div>
                            <div className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                              {formatMimeLabel(file.mimeType)}
                              {sizeLabel ? ` · ${sizeLabel}` : ''}
                              {file.modifiedTime ? ` · ${formatDateTime(file.modifiedTime)}` : ''}
                            </div>
                          </div>
                        </div>
                        {href && (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#1a73e8] ring-1 ring-black/[0.08] hover:bg-[#e8f0fe] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/10"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* YOUTUBE & INSTAGRAM AUTOMATION TAB */}
          {tab === 'social' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#f0f4f9] p-4 text-xs leading-relaxed text-[#444746] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]">
                Auto-posting to <strong>YouTube</strong> and <strong>Instagram</strong> requires
                verified developer credentials from Google & Meta (not a browser-only toggle). Here
                is the exact real-world setup required before deploying live social automation:
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {/* YouTube card */}
                <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-5 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#fce8e6] text-[#d93025] dark:bg-[#3c2322] dark:text-[#f28b82]">
                          <Video className="h-4.5 w-4.5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                            YouTube Automation
                          </h3>
                          <p className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                            YouTube Data API v3
                          </p>
                        </div>
                      </div>
                      <span className="rounded-md bg-[#fef7e0] px-2 py-0.5 text-[10.5px] font-medium text-[#b06000] dark:bg-[#3b2f13] dark:text-[#fdd663]">
                        External Setup
                      </span>
                    </div>
                    <ul className="mt-3 space-y-1.5 text-xs text-[#444746] dark:text-[#d4d4d8]">
                      <li>1. Enable YouTube Data API v3 in Google Cloud Console.</li>
                      <li>2. Add upload permission & complete Google OAuth verification.</li>
                      <li>3. Configure server-side scheduled upload jobs on your domain.</li>
                    </ul>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenScriptStudio();
                      }}
                      className="rounded-full bg-[#1a73e8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                    >
                      Write Shorts Script
                    </button>
                    <a
                      href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 hover:bg-[#f0f4f9] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/10"
                    >
                      <span>API Console</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                {/* Instagram card */}
                <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-5 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f3e8fd] text-[#8430ce] dark:bg-[#2d1c3d] dark:text-[#d7aefb]">
                          <Instagram className="h-4.5 w-4.5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                            Instagram Automation
                          </h3>
                          <p className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                            Meta Graph API
                          </p>
                        </div>
                      </div>
                      <span className="rounded-md bg-[#fef7e0] px-2 py-0.5 text-[10.5px] font-medium text-[#b06000] dark:bg-[#3b2f13] dark:text-[#fdd663]">
                        External Setup
                      </span>
                    </div>
                    <ul className="mt-3 space-y-1.5 text-xs text-[#444746] dark:text-[#d4d4d8]">
                      <li>1. Convert to an Instagram Business or Creator account linked to a Page.</li>
                      <li>2. Create a Meta Developer app & request publishing permissions via App Review.</li>
                      <li>3. Store the long-lived token securely on your production backend.</li>
                    </ul>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCreateStudio();
                      }}
                      className="rounded-full bg-[#1a73e8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                    >
                      Make Poster / Clip
                    </button>
                    <a
                      href="https://developers.facebook.com/docs/instagram-platform/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 hover:bg-[#f0f4f9] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/10"
                    >
                      <span>Meta Docs</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-black/[0.06] bg-white p-4 dark:border-white/[0.08] dark:bg-black">
                <div className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Live Right Now Inside EVARADO
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
                  <strong>Gmail</strong>, <strong>Google Calendar</strong>, and{' '}
                  <strong>Google Drive</strong> work live in the tabs above once connected. Switch
                  to those tabs to read & send emails, manage events, and search your Drive files.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Explicit Confirmation Dialog for Mutating Actions */}
        {pendingAction && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/10">
              <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                {pendingAction.kind === 'send_email' && 'Confirm sending email?'}
                {pendingAction.kind === 'create_event' && 'Add event to Google Calendar?'}
                {pendingAction.kind === 'delete_event' && 'Delete event from Google Calendar?'}
              </h3>

              <div className="mt-3 space-y-2 rounded-2xl bg-[#f0f4f9] p-3.5 text-xs text-[#1f1f1f] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
                {pendingAction.kind === 'send_email' && (
                  <>
                    <div>
                      <span className="font-semibold">To:</span> {pendingAction.to}
                    </div>
                    <div>
                      <span className="font-semibold">Subject:</span> {pendingAction.subject}
                    </div>
                    <div className="max-h-32 overflow-y-auto whitespace-pre-wrap border-t border-black/10 pt-2 text-[#444746] dark:border-white/10 dark:text-[#d4d4d8]">
                      {pendingAction.body}
                    </div>
                  </>
                )}
                {pendingAction.kind === 'create_event' && (
                  <>
                    <div>
                      <span className="font-semibold">Event:</span> {pendingAction.title}
                    </div>
                    <div>
                      <span className="font-semibold">When:</span>{' '}
                      {formatDateTime(pendingAction.startIso)} –{' '}
                      {formatDateTime(pendingAction.endIso)}
                    </div>
                    {pendingAction.location && (
                      <div>
                        <span className="font-semibold">Location:</span> {pendingAction.location}
                      </div>
                    )}
                  </>
                )}
                {pendingAction.kind === 'delete_event' && (
                  <div>
                    This will permanently remove <strong>{pendingAction.title}</strong> from your
                    primary Google Calendar. This action cannot be undone.
                  </div>
                )}
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={executingAction}
                  onClick={() => setPendingAction(null)}
                  className="min-h-[40px] rounded-full bg-[#f0f4f9] px-4 text-xs font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] disabled:opacity-60 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={executingAction}
                  onClick={() => void executePendingAction()}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white disabled:opacity-60 ${
                    pendingAction.kind === 'delete_event'
                      ? 'bg-[#b3261e] hover:bg-[#8c1d18]'
                      : 'bg-[#1a73e8] hover:bg-[#1557b0]'
                  }`}
                >
                  {executingAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {pendingAction.kind === 'send_email' && 'Confirm & Send'}
                    {pendingAction.kind === 'create_event' && 'Confirm & Add'}
                    {pendingAction.kind === 'delete_event' && 'Delete Event'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
