import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { playGiftCodeCelebrationSound } from '../../lib/soundEffects';
import { listSharePointsRecipients, sharePointsToFriend } from '../../services/memberService';
import { AvatarDisplay } from '../AvatarDisplay';
import { type SharePointsRecipient, type SharePointsResult } from '../../types/domain';

interface SharePointsCardProps {
  currentUserId: string;
  availablePoints: number;
  onSent: (result: SharePointsResult) => Promise<void> | void;
}

const EXCLUDED_PHONE_DIGITS = '09618768471';
const CONFETTI_COLORS = ['#FFE28A', '#F5B301', '#FFFDF9', '#FF5A73', '#C21833', '#F7D260'];

interface ConfettiPiece {
  id: number;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
  color: string;
  size: string;
  rounded: boolean;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function SharePointsCard({
  currentUserId,
  availablePoints,
  onSent,
}: SharePointsCardProps) {
  const [recipients, setRecipients] = useState<SharePointsRecipient[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState<SharePointsRecipient | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [confettiNonce, setConfettiNonce] = useState(0);
  const confettiTimerRef = useRef<number | null>(null);

  const safeBalance = Math.max(0, Math.floor(Number(availablePoints) || 0));

  const confettiPieces = useMemo<ConfettiPiece[]>(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / 24 + (idx % 2 === 0 ? 0.08 : -0.08);
        const dist = 76 + (idx % 4) * 24;
        return {
          id: idx,
          tx: `${Math.round(Math.cos(angle) * dist)}px`,
          ty: `${Math.round(Math.sin(angle) * dist - 28)}px`,
          rot: `${(idx % 2 === 0 ? 1 : -1) * (160 + (idx % 5) * 55)}deg`,
          delay: `${(idx % 6) * 0.035}s`,
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
          size: idx % 3 === 0 ? 'h-2.5 w-2.5' : 'h-2 w-3.5',
          rounded: idx % 3 === 0,
        };
      }),
    [],
  );

  const loadRecipients = useCallback(async () => {
    setLoadingRecipients(true);
    setLoadError(null);
    try {
      const res = await listSharePointsRecipients();
      if (res.status !== 'success') {
        setLoadError(res.message ?? 'Could not load members right now.');
        return;
      }
      const filtered = (res.data ?? []).filter((entry) => {
        if (!entry.id || entry.id === currentUserId) return false;
        if (digitsOnly(entry.phone_number) === EXCLUDED_PHONE_DIGITS) return false;
        return true;
      });
      setRecipients(filtered);
    } finally {
      setLoadingRecipients(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadRecipients();
    return () => {
      if (confettiTimerRef.current !== null) {
        window.clearTimeout(confettiTimerRef.current);
      }
    };
  }, [loadRecipients]);

  const filteredRecipients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = digitsOnly(q);
    if (!q) return recipients;
    return recipients.filter((entry) => {
      const nameMatch = entry.full_name.toLowerCase().includes(q);
      const phoneMatch =
        entry.phone_number.toLowerCase().includes(q) ||
        (qDigits.length > 0 && digitsOnly(entry.phone_number).includes(qDigits));
      return nameMatch || phoneMatch;
    });
  }, [recipients, search]);

  const parsedAmount = useMemo(() => {
    if (!amountInput.trim()) return 0;
    const n = Number(amountInput);
    if (!Number.isFinite(n)) return NaN;
    return Math.floor(n);
  }, [amountInput]);

  const amountIsValid =
    Number.isInteger(parsedAmount) && parsedAmount >= 1 && parsedAmount <= safeBalance;

  const canSubmit = Boolean(selectedRecipient && amountIsValid && !sending && safeBalance >= 1);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);
    setSuccessBanner(null);

    if (!selectedRecipient) {
      setError('Please select a registered member recipient first.');
      return;
    }
    if (!amountInput.trim() || !Number.isFinite(Number(amountInput))) {
      setError('Please enter a valid number of points.');
      return;
    }
    const rawNum = Number(amountInput);
    if (!Number.isInteger(rawNum) || rawNum < 1) {
      setError('Amount must be a whole number of at least 1 point.');
      return;
    }
    if (rawNum > safeBalance) {
      setError(`You only have ${safeBalance.toLocaleString()} available pts.`);
      return;
    }

    setSending(true);
    try {
      const res = await sharePointsToFriend({
        recipientId: selectedRecipient.id,
        recipientName: selectedRecipient.full_name,
        amount: rawNum,
        message: message.trim() || undefined,
      });

      if (res.status !== 'success' || !res.data) {
        setError(res.message ?? 'Could not send points. Please try again.');
        return;
      }

      playGiftCodeCelebrationSound();
      setConfettiNonce((n) => n + 1);
      if (confettiTimerRef.current !== null) {
        window.clearTimeout(confettiTimerRef.current);
      }
      confettiTimerRef.current = window.setTimeout(() => {
        setConfettiNonce(0);
      }, 2200);

      setSuccessBanner(
        `Sent ${res.data.amount.toLocaleString()} pts to ${res.data.recipient_name}! 🎉`,
      );
      setAmountInput('');
      setMessage('');
      setSelectedRecipient(null);
      setSearch('');

      await onSent(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send points.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Share Points to Friend"
      className="animate-fade-up relative overflow-hidden rounded-[24px] border-2 border-[#F5B301] bg-gradient-to-br from-[#680715] via-[#8F0E21] to-[#B8142C] text-white shadow-[0_18px_38px_-14px_rgba(104,7,21,0.68)]"
    >
      {/* Top Gold Shimmer Strip */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-gradient-to-r from-[#F5B301] via-[#FFE28A] to-[#F5B301]"
      />

      {/* Decorative Sparkles */}
      <Sparkles
        aria-hidden="true"
        className="pointer-events-none absolute right-4 top-4 h-4 w-4 text-[#FFE28A]/90 animate-pulse"
      />

      {/* Confetti Burst Layer on Successful Send */}
      {confettiNonce > 0 ? (
        <div
          key={confettiNonce}
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 z-30 h-0 w-0"
        >
          {confettiPieces.map((piece) => (
            <span
              key={piece.id}
              className={`confetti-coin absolute -left-1 -top-1 block ${piece.size} ${
                piece.rounded ? 'rounded-full' : 'rounded-xs'
              }`}
              style={
                {
                  backgroundColor: piece.color,
                  animationDelay: piece.delay,
                  '--tx': piece.tx,
                  '--ty': piece.ty,
                  '--rot': piece.rot,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ) : null}

      <div className="p-4 space-y-3.5">
        {/* Card Header */}
        <div className="flex items-start justify-between gap-2.5 pr-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#FFE28A] bg-gradient-to-br from-[#FFE28A] via-[#F5B301] to-[#C98E00] text-[#680715] shadow-sm">
              <Send className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-[16px] font-extrabold leading-tight text-white">
                Share Points to Friend
              </h3>
              <p className="mt-0.5 text-[11px] font-medium text-[#FFE28A]/90">
                Send points directly with a celebration pop-up
              </p>
            </div>
          </div>
        </div>

        {/* Available Balance Strip */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#FFE28A]/40 bg-black/20 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FFE28A]">
            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Your Balance</span>
          </span>
          <span className="font-display text-[16px] font-extrabold text-white tabular-nums">
            {safeBalance.toLocaleString()} pts
          </span>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {/* Recipient Picker */}
          <div className="space-y-2 rounded-2xl border border-[#FFE28A]/45 bg-[#FFFDF9] p-3 text-[#1A1615]">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="share-points-search"
                className="text-[11px] font-extrabold uppercase tracking-wider text-[#680715]"
              >
                Choose Recipient
              </label>
              <button
                type="button"
                disabled={loadingRecipients}
                onClick={() => void loadRecipients()}
                aria-label="Refresh recipient list"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8F0E21] hover:text-[#680715] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loadingRecipients ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            {selectedRecipient ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-[#F5B301] bg-[#FFF8E6] px-3 py-2">
                <AvatarDisplay
                  name={selectedRecipient.full_name}
                  avatarUrl={selectedRecipient.avatar_url}
                  avatarPreset={selectedRecipient.avatar_preset}
                  sizeClass="h-8 w-8"
                  textClass="text-[11px]"
                  ringClass="ring-1 ring-[#F5B301]"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-extrabold text-[#1A1615]">
                    {selectedRecipient.full_name}
                  </p>
                  {selectedRecipient.phone_number ? (
                    <p className="truncate font-mono text-[11px] text-[#7A6F6B]">
                      {selectedRecipient.phone_number}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRecipient(null);
                    setError(null);
                  }}
                  aria-label="Clear selected recipient"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#680715]/10 text-[#680715] hover:bg-[#680715]/20 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#9A908C]"
                    aria-hidden="true"
                  />
                  <input
                    id="share-points-search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search member name or phone…"
                    autoComplete="off"
                    className="h-10 w-full rounded-xl border border-[#E5D7BF] bg-white pl-8.5 pr-3 text-[13px] text-[#1A1615] placeholder:text-[#9A908C] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                  />
                </div>

                {loadError ? (
                  <div className="flex items-start gap-2 rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-3 py-2 text-[11px] text-[#8E0E22]">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{loadError}</span>
                  </div>
                ) : loadingRecipients ? (
                  <p className="py-3 text-center text-[12px] text-[#7A6F6B]">
                    Loading registered members…
                  </p>
                ) : filteredRecipients.length === 0 ? (
                  <div className="flex flex-col items-center gap-1 py-3 text-center text-[#7A6F6B]">
                    <UserRound className="h-4 w-4 text-[#B9AEA9]" aria-hidden="true" />
                    <p className="text-[12px]">
                      {search.trim()
                        ? 'No matching members found.'
                        : 'No recipients available yet.'}
                    </p>
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto overscroll-y-contain divide-y divide-[#F2EAE0] rounded-xl border border-[#EFE2CA] bg-white">
                    {filteredRecipients.map((recipient) => (
                      <button
                        key={recipient.id}
                        type="button"
                        onClick={() => {
                          setSelectedRecipient(recipient);
                          setError(null);
                          setSuccessBanner(null);
                        }}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-[#FFF8E6] cursor-pointer"
                      >
                        <AvatarDisplay
                          name={recipient.full_name}
                          avatarUrl={recipient.avatar_url}
                          avatarPreset={recipient.avatar_preset}
                          sizeClass="h-8 w-8"
                          textClass="text-[11px]"
                          ringClass="ring-1 ring-[#E9D3A1]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-bold text-[#1A1615]">
                            {recipient.full_name}
                          </p>
                          {recipient.phone_number ? (
                            <p className="truncate font-mono text-[11px] text-[#7A6F6B]">
                              {recipient.phone_number}
                            </p>
                          ) : null}
                        </div>
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#C98E00] opacity-50" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Points Amount Input + Quick Chips */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="share-points-amount"
                className="text-[11px] font-extrabold uppercase tracking-wider text-[#FFE28A]"
              >
                Points Amount
              </label>
              <div className="flex items-center gap-1">
                {[10, 50, 100].map((val) => {
                  const disabledChip = val > safeBalance;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={disabledChip || sending}
                      onClick={() => {
                        setAmountInput(String(val));
                        setError(null);
                      }}
                      className="rounded-full border border-[#FFE28A]/55 bg-black/20 px-2.5 py-0.5 text-[10px] font-bold text-[#FFE28A] hover:bg-black/35 disabled:opacity-35 cursor-pointer"
                    >
                      {val}
                    </button>
                  );
                })}
                {safeBalance > 0 ? (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setAmountInput(String(safeBalance));
                      setError(null);
                    }}
                    className="rounded-full border border-[#FFE28A] bg-[#F5B301]/25 px-2.5 py-0.5 text-[10px] font-extrabold text-[#FFE28A] hover:bg-[#F5B301]/40 disabled:opacity-35 cursor-pointer"
                  >
                    Max
                  </button>
                ) : null}
              </div>
            </div>
            <input
              id="share-points-amount"
              type="number"
              inputMode="numeric"
              min={1}
              max={safeBalance > 0 ? safeBalance : undefined}
              step={1}
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder={safeBalance > 0 ? `1 – ${safeBalance.toLocaleString()}` : '0 pts available'}
              disabled={sending || safeBalance < 1}
              className="h-11 w-full rounded-xl border border-[#FFE28A]/70 bg-[#FFFDF9] px-3.5 font-display text-[15px] font-extrabold text-[#1A1615] tabular-nums placeholder:font-sans placeholder:text-[13px] placeholder:font-medium placeholder:text-[#9A908C] focus:border-[#F5B301] focus:outline-none focus:ring-2 focus:ring-[#FFE28A]/40 disabled:opacity-60"
            />
            {amountInput.trim() && !amountIsValid ? (
              <p className="text-[11px] font-semibold text-[#FFE28A]">
                Enter a whole number between 1 and {safeBalance.toLocaleString()} pts.
              </p>
            ) : null}
          </div>

          {/* Optional Personal Message */}
          <div className="space-y-1.5">
            <label
              htmlFor="share-points-message"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-[#FFE28A]"
            >
              Personal Message <span className="font-medium normal-case text-white/75">(optional)</span>
            </label>
            <input
              id="share-points-message"
              type="text"
              maxLength={140}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g., God bless! Enjoy these points!"
              disabled={sending}
              className="h-11 w-full rounded-xl border border-[#FFE28A]/55 bg-[#FFFDF9] px-3.5 text-[13px] text-[#1A1615] placeholder:text-[#9A908C] focus:border-[#F5B301] focus:outline-none focus:ring-2 focus:ring-[#FFE28A]/40 disabled:opacity-60"
            />
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[#FFE28A]/60 bg-black/30 px-3 py-2 text-[#FFE28A]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="text-[12px] font-semibold leading-snug break-words">{error}</p>
            </div>
          ) : null}

          {successBanner ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-[#FFE28A] bg-[#FFF8E6] px-3 py-2.5 text-[#680715] shadow-sm"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
              <p className="text-[12px] font-extrabold leading-snug">{successBanner}</p>
            </div>
          ) : null}

          {/* Bold Metallic-Gold Send Points Button */}
          <button
            type="submit"
            disabled={!canSubmit}
            className="btn-shimmer-gold press-tactile flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#FFE28A] bg-gradient-to-b from-[#FFE28A] via-[#F5B301] to-[#C98E00] text-[15px] font-extrabold text-[#680715] shadow-[0_10px_22px_-8px_rgba(0,0,0,0.45)] hover:brightness-105 disabled:opacity-55 cursor-pointer"
          >
            <Send className="h-4.5 w-4.5" aria-hidden="true" />
            <span>
              {sending
                ? 'Sending Points…'
                : selectedRecipient && amountIsValid
                  ? `Send ${parsedAmount.toLocaleString()} pts`
                  : 'Send Points'}
            </span>
          </button>
        </form>
      </div>
    </section>
  );
}
