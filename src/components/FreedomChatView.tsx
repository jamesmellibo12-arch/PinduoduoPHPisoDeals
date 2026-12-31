import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  Pin,
  PinOff,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AvatarDisplay } from './AvatarDisplay';
import { LeadershipBadge } from './LeadershipBadge';
import { MemberCardModal } from './MemberCardModal';
import { StatusNotice } from './StatusNotice';
import {
  resolveDisplayNameWithLeadership,
  resolveLeadershipInfo,
} from '../config/leadership';
import { playChatReceiveSound, playChatSendSound } from '../lib/soundEffects';
import {
  deleteFreedomMessage,
  fetchFreedomChatMessages,
  formatChatTimestamp,
  sendFreedomChatMessage,
  subscribeToFreedomChat,
  togglePinFreedomMessage,
} from '../services/freedomChatService';
import { type FreedomChatMessage, type UserProfile } from '../types/domain';

interface FreedomChatViewProps {
  currentUser: UserProfile;
  isAdmin?: boolean;
  onBack?: () => void;
}

const POLL_INTERVAL_MS = 5000;
const MESSAGE_LIMIT = 60;
const MAX_CHARS = 600;

export function FreedomChatView({ currentUser, isAdmin = false, onBack }: FreedomChatViewProps) {
  const [messages, setMessages] = useState<FreedomChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pinnedExpanded, setPinnedExpanded] = useState(false);
  const [selectedMember, setSelectedMember] = useState<{
    userId: string;
    name: string;
    openNonce: number;
  } | null>(null);
  const [modalRefreshNonce, setModalRefreshNonce] = useState(0);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);
  const openNonceRef = useRef(0);
  const selectedMemberIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedMemberIdRef.current = selectedMember?.userId ?? null;
  }, [selectedMember]);

  const openMemberCard = useCallback((userId: string, name: string) => {
    openNonceRef.current += 1;
    setSelectedMember({ userId, name, openNonce: openNonceRef.current });
  }, []);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    try {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto',
      });
    } catch {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const loadMessages = useCallback(
    async (opts: { silent?: boolean; forceScroll?: boolean } = {}) => {
      if (!opts.silent) setLoading(true);
      try {
        const res = await fetchFreedomChatMessages(MESSAGE_LIMIT);
        if (res.status !== 'success') {
          setError(res.message ?? 'Could not load Freedom Chat.');
          return;
        }
        setError(null);
        const nextList = res.data ?? [];

        const el = scrollRef.current;
        const wasNearBottom = el
          ? el.scrollHeight - el.scrollTop - el.clientHeight < 120
          : true;

        // Play a gentle chime only if a genuinely new message from someone else arrived after initial load
        if (initialLoadedRef.current) {
          const hasNewForeign = nextList.some(
            (m) => !knownIdsRef.current.has(m.id) && m.user_id !== currentUser.id,
          );
          if (hasNewForeign) {
            playChatReceiveSound();
          }
        }

        knownIdsRef.current = new Set(nextList.map((m) => m.id));
        const isFirstLoad = !initialLoadedRef.current;
        initialLoadedRef.current = true;
        setMessages(nextList);

        if (isFirstLoad || opts.forceScroll || wasNearBottom) {
          window.requestAnimationFrame(() => scrollToBottom(!isFirstLoad));
        }
      } finally {
        if (!opts.silent) setLoading(false);
      }
    },
    [currentUser.id, scrollToBottom],
  );

  useEffect(() => {
    void loadMessages({ silent: false, forceScroll: true });

    const unsubscribe = subscribeToFreedomChat(
      () => {
        void loadMessages({ silent: true });
      },
      (updatedUserId) => {
        if (selectedMemberIdRef.current && selectedMemberIdRef.current === updatedUserId) {
          setModalRefreshNonce((n) => n + 1);
        }
      },
    );

    // 5-second fallback poll for Messenger / Facebook Lite WebViews
    const poll = window.setInterval(() => {
      void loadMessages({ silent: true });
    }, POLL_INTERVAL_MS);

    return () => {
      unsubscribe();
      window.clearInterval(poll);
    };
  }, [loadMessages]);

  const handleSend = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;

    setSending(true);
    setError(null);
    try {
      const res = await sendFreedomChatMessage({
        userId: currentUser.id,
        message: text,
        isAdminBadge: Boolean(isAdmin),
      });

      if (res.status !== 'success') {
        setError(res.message ?? 'Could not send message.');
        return;
      }

      setDraft('');
      playChatSendSound();
      await loadMessages({ silent: true, forceScroll: true });
    } finally {
      setSending(false);
    }
  };

  const handleTogglePin = async (msg: FreedomChatMessage) => {
    if (!isAdmin) return;
    setActionBusyId(msg.id);
    try {
      const res = await togglePinFreedomMessage(msg.id, !msg.is_pinned);
      if (res.status !== 'success') {
        setError(res.message ?? 'Could not update pin.');
        return;
      }
      await loadMessages({ silent: true });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDelete = async (msgId: string) => {
    if (!isAdmin) return;
    setActionBusyId(msgId);
    try {
      const res = await deleteFreedomMessage(msgId);
      if (res.status !== 'success') {
        setError(res.message ?? 'Could not delete message.');
        return;
      }
      setConfirmDeleteId(null);
      await loadMessages({ silent: true });
    } finally {
      setActionBusyId(null);
    }
  };

  const pinnedMessages = messages.filter((m) => m.is_pinned);
  const latestPinned = pinnedMessages[pinnedMessages.length - 1] ?? null;

  return (
    <div className="fixed inset-0 z-50 mx-auto flex h-dvh w-full max-w-[430px] flex-col overflow-hidden bg-[#FFFDF9] shadow-2xl">
      {/* Sticky Full-Screen Crimson Header */}
      <div
        className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2.5 px-3.5 py-3 text-white"
        style={{
          background: 'linear-gradient(135deg, #8E0E22 0%, #B8142C 62%, #7A0918 100%)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#FFE59B]/60 bg-white/15">
              <MessageCircle className="h-5 w-5 text-[#FFE59B]" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-[16px] font-bold truncate">Freedom Chat</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-[#FFF5E4]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80] animate-pulse" />
                Live
              </span>
            </div>
            <p className="text-[11px] text-[#FFF5E4]/85 truncate">
              {isAdmin
                ? 'Admin mode · Gold ADMIN badge enabled'
                : 'Tap any avatar or name to view profile card'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadMessages({ silent: false })}
          aria-label="Refresh Freedom Chat"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {/* Gold Accent Hairline */}
      <div
        className="h-[2px] w-full shrink-0"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, #D4AF37 25%, #FFE59B 50%, #D4AF37 75%, transparent 100%)',
        }}
      />

      {/* Compact Collapsible Pinned Message Strip */}
      {latestPinned ? (
        <div className="shrink-0 border-b border-[#E8DAC0] bg-[#FFF9EE] px-3.5 py-2">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => setPinnedExpanded((prev) => !prev)}
              aria-expanded={pinnedExpanded}
              className="flex min-w-0 flex-1 items-start gap-2 text-left cursor-pointer"
            >
              <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B8142C]" aria-hidden="true" />
              <div className="min-w-0 flex-1 text-[12px]">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-[#7A5416] truncate">
                    {latestPinned.full_name}
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#A97E2F]">
                    Pinned
                  </span>
                </div>
                <p
                  className={`mt-0.5 text-[#4C3E26] ${
                    pinnedExpanded ? 'whitespace-pre-wrap break-words' : 'line-clamp-1'
                  }`}
                >
                  {latestPinned.message}
                </p>
              </div>
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#8A6520]">
                {pinnedExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
            </button>
            {isAdmin ? (
              <button
                type="button"
                disabled={actionBusyId === latestPinned.id}
                onClick={() => void handleTogglePin(latestPinned)}
                className="shrink-0 rounded-lg border border-[#E6C782] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7A5416] hover:bg-[#FDF2F3] cursor-pointer"
              >
                Unpin
              </button>
            ) : null}
          </div>
          {pinnedExpanded ? (
            <button
              type="button"
              onClick={() => openMemberCard(latestPinned.user_id, latestPinned.full_name)}
              className="mt-1.5 ml-5 text-[11px] font-semibold text-[#B8142C] hover:underline cursor-pointer"
            >
              View {latestPinned.full_name}&apos;s profile card
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="shrink-0 border-b border-[#F2E4D0] bg-[#FFFBF5] px-4 py-3">
          <StatusNotice tone="warning" message={error} />
        </div>
      ) : null}

      {/* Scrollable Chat Thread */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3.5 py-4 space-y-3.5"
        style={{
          background:
            'radial-gradient(circle at top right, rgba(245,212,135,0.14) 0%, transparent 46%), linear-gradient(180deg, #FFFBF6 0%, #F7F1E9 100%)',
        }}
      >
        {loading && messages.length === 0 ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className={`flex items-end gap-2.5 ${n === 2 ? 'justify-end' : 'justify-start'}`}
              >
                {n !== 2 ? <div className="h-9 w-9 animate-pulse rounded-full bg-[#EAE2D8]" /> : null}
                <div className="h-14 w-52 animate-pulse rounded-2xl bg-[#EAE2D8]" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center px-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#E9D3A1] bg-[#FFF9EE] text-[#B8142C]">
              <MessageCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3 font-display text-[15px] font-bold text-[#1A1615]">
              Welcome to Freedom Chat!
            </p>
            <p className="mt-1 max-w-xs text-[12px] text-[#5E5552]">
              Say hello, share blessings, or celebrate your latest Piso Deal win with the community.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.user_id === currentUser.id;
            const isAdminMsg = msg.is_admin_badge;
            const isBusy = actionBusyId === msg.id;
            const effectivePhone = isMine ? currentUser.phone_number : msg.phone_number;
            const senderDisplayName = resolveDisplayNameWithLeadership({
              phoneNumber: effectivePhone,
              rawName: msg.full_name,
            });
            const senderLeadership = resolveLeadershipInfo({
              phoneNumber: effectivePhone,
              fullName: senderDisplayName,
            });

            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                {/* Left Avatar for others */}
                {!isMine ? (
                  <button
                    type="button"
                    onClick={() => openMemberCard(msg.user_id, senderDisplayName)}
                    className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8142C] cursor-pointer transition-transform hover:scale-105"
                    aria-label={`View ${senderDisplayName}'s profile`}
                  >
                    <AvatarDisplay
                      name={senderDisplayName}
                      avatarUrl={msg.avatar_url}
                      avatarPreset={msg.avatar_preset}
                      avatarVersion={msg.avatar_updated_at}
                      sizeClass="h-9 w-9"
                      textClass="text-[12px]"
                      ringClass={
                        isAdminMsg
                          ? 'ring-2 ring-[#D4AF37] shadow-sm'
                          : 'ring-2 ring-white shadow-sm'
                      }
                    />
                  </button>
                ) : null}

                <div
                  className={`flex min-w-0 max-w-[82%] flex-col ${
                    isMine ? 'items-end' : 'items-start'
                  }`}
                >
                  {/* Sender Header: Full Name + Leadership Badge + Rank Badge Pill + ADMIN badge */}
                  <div
                    className={`mb-1 flex flex-wrap items-center gap-1.5 px-1 ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openMemberCard(msg.user_id, senderDisplayName)}
                      className="text-[12px] font-bold text-[#1A1615] hover:text-[#B8142C] hover:underline cursor-pointer"
                    >
                      {senderDisplayName}
                    </button>

                    {senderLeadership ? (
                      <LeadershipBadge info={senderLeadership} size="xs" />
                    ) : null}

                    {isAdminMsg ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-[#D4AF37] bg-gradient-to-r from-[#8E0E22] to-[#B8142C] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#FFE59B] shadow-sm">
                        <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                        ADMIN
                      </span>
                    ) : null}

                    <span
                      className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold text-white leading-none shadow-sm"
                      style={{ backgroundColor: msg.badge_color || '#B07D56' }}
                    >
                      {msg.rank_name}
                    </span>

                    {msg.is_pinned ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#A97E2F]">
                        <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                        Pinned
                      </span>
                    ) : null}
                  </div>

                  {/* Message Bubble */}
                  <div
                    className={`relative max-w-full rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed break-words [overflow-wrap:anywhere] whitespace-pre-wrap shadow-sm ${
                      isAdminMsg
                        ? `border-2 border-[#D4AF37] bg-gradient-to-br from-[#FFFDF5] via-[#FFF7E2] to-[#FBEBC4] text-[#3B260A] shadow-[0_4px_14px_-6px_rgba(180,130,30,0.45)] ${
                            isMine ? 'rounded-br-md' : 'rounded-bl-md'
                          }`
                        : isMine
                          ? 'rounded-br-md bg-gradient-to-br from-[#C41630] to-[#980E22] text-white'
                          : 'rounded-bl-md border border-[#EDE3D8] bg-white text-[#1A1615]'
                    }`}
                  >
                    {msg.message}
                  </div>

                  {/* Timestamp + Admin Moderation Controls */}
                  <div
                    className={`mt-1 flex items-center gap-2 px-1 text-[10px] text-[#827874] ${
                      isMine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <span className="tabular-nums">{formatChatTimestamp(msg.created_at)}</span>

                    {isAdmin ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTogglePin(msg)}
                          title={msg.is_pinned ? 'Unpin message' : 'Pin message'}
                          aria-label={msg.is_pinned ? 'Unpin message' : 'Pin message'}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#827874] hover:bg-[#EFE7DD] hover:text-[#A97E2F] disabled:opacity-40 cursor-pointer"
                        >
                          {msg.is_pinned ? (
                            <PinOff className="h-3 w-3" />
                          ) : (
                            <Pin className="h-3 w-3" />
                          )}
                        </button>

                        {confirmDeleteId === msg.id ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FDF2F3] px-1.5 py-0.5 text-[10px]">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(msg.id)}
                              className="font-bold text-[#B8142C] hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                            <span className="text-[#C7B9B5]">·</span>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[#5E5552] hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(msg.id)}
                            title="Delete message"
                            aria-label="Delete message"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#827874] hover:bg-[#FDF2F3] hover:text-[#B8142C] disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Right Avatar for own messages */}
                {isMine ? (
                  <button
                    type="button"
                    onClick={() => openMemberCard(msg.user_id, msg.full_name)}
                    className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8142C] cursor-pointer transition-transform hover:scale-105"
                    aria-label={`View your profile card`}
                  >
                    <AvatarDisplay
                      name={
                        [currentUser.first_name, currentUser.last_name].filter(Boolean).join(' ') ||
                        msg.full_name
                      }
                      avatarUrl={currentUser.avatar_url}
                      avatarPreset={currentUser.avatar_preset}
                      avatarVersion={currentUser.updated_at}
                      sizeClass="h-9 w-9"
                      textClass="text-[12px]"
                      ringClass={
                        isAdminMsg
                          ? 'ring-2 ring-[#D4AF37] shadow-sm'
                          : 'ring-2 ring-[#E9D3A1] shadow-sm'
                      }
                    />
                  </button>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {/* Sticky Bottom Messenger Composer */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="shrink-0 border-t border-[#EAE0D5] bg-white px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-end gap-2">
          <div className="relative flex-1">
            <textarea
              rows={1}
              maxLength={MAX_CHARS}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                isAdmin
                  ? 'Write an announcement or friendly reply as ADMIN…'
                  : 'Write a message to the community…'
              }
              className="max-h-28 min-h-[44px] w-full resize-none rounded-2xl border border-[#DDD6D2] bg-[#FAF7F3] px-4 py-2.5 text-[14px] text-[#1A1615] placeholder:text-[#968C88] focus:border-[#B8142C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />
            {draft.length > 480 ? (
              <span className="absolute bottom-1.5 right-3 text-[10px] font-medium text-[#827874] tabular-nums">
                {draft.length}/{MAX_CHARS}
              </span>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="Send message"
            className="press-tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#B8142C] to-[#8E0E22] text-white shadow-sm hover:brightness-105 disabled:opacity-45 transition-all cursor-pointer"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>

      <MemberCardModal
        userId={selectedMember?.userId ?? null}
        fallbackName={selectedMember?.name}
        openNonce={selectedMember?.openNonce}
        refreshNonce={modalRefreshNonce}
        onClose={() => setSelectedMember(null)}
      />
    </div>
  );
}
