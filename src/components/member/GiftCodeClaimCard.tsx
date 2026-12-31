import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Gift, Sparkles, Ticket } from 'lucide-react';
import { playCheckInSound } from '../../lib/soundEffects';
import { claimGiftCode } from '../../services/memberService';

interface GiftCodeClaimCardProps {
  onClaimed: () => Promise<void> | void;
}

export function GiftCodeClaimCard({ onClaimed }: GiftCodeClaimCardProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<{
    code: string;
    points: number;
  } | null>(null);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned || submitting) return;

    setSubmitting(true);
    setError(null);
    setCelebration(null);
    try {
      const res = await claimGiftCode(cleaned);
      if (res.status !== 'success' || !res.data) {
        setError(res.message ?? 'Could not claim gift code.');
        return;
      }

      playCheckInSound();
      setCelebration({
        code: res.data.code,
        points: res.data.points_awarded,
      });
      setCode('');

      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
      clearTimerRef.current = window.setTimeout(() => {
        setCelebration(null);
        clearTimerRef.current = null;
      }, 6000);

      await onClaimed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not claim gift code. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Claim a Gift Code"
      className="animate-fade-up relative overflow-hidden rounded-2xl border border-[#D4AF37] bg-gradient-to-br from-[#FFFDF7] via-[#FBF1DA] to-[#F5E2B3] shadow-[0_10px_24px_-14px_rgba(169,126,47,0.45)]"
    >
      {/* Decorative Ticket Side Notches */}
      <span
        className="pointer-events-none absolute -left-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full border border-[#D4AF37] bg-[#FBF6EE]"
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute -right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full border border-[#D4AF37] bg-[#FBF6EE]"
        aria-hidden="true"
      />

      {/* Top Subtle Shimmer Accent */}
      <div
        className="h-[3px] w-full"
        style={{
          background:
            'linear-gradient(90deg, #7A0918 0%, #D4AF37 32%, #FFE59B 50%, #D4AF37 68%, #7A0918 100%)',
        }}
        aria-hidden="true"
      />

      <div className="px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#B8142C] to-[#7A0918] text-[#FFE59B] shadow-xs">
              <Gift className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-[14px] font-bold leading-tight text-[#5A0712]">
                Have a Gift Code?
              </h3>
              <p className="text-[11px] text-[#70531E] truncate">
                Enter your code to claim bonus points
              </p>
            </div>
          </div>
          <Ticket className="h-4 w-4 shrink-0 text-[#A97E2F]" aria-hidden="true" />
        </div>

        <div className="border-t border-dashed border-[#D4AF37]/75" aria-hidden="true" />

        <form onSubmit={(e) => void handleSubmit(e)} className="flex items-center gap-2">
          <input
            type="text"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              if (error) setError(null);
            }}
            placeholder="ENTER CODE"
            aria-label="Gift code"
            maxLength={32}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            disabled={submitting}
            className="h-11 min-w-0 flex-1 rounded-xl border border-[#D4AF37]/80 bg-white/95 px-3 font-mono text-[13px] font-bold tracking-wider text-[#1A1615] placeholder:font-sans placeholder:font-medium placeholder:tracking-normal placeholder:text-[#9A908C] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={submitting || !code.trim()}
            className="press-tactile inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#8E0E22] px-4 text-[13px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-55 cursor-pointer"
          >
            <span>{submitting ? 'Claiming…' : 'Claim'}</span>
          </button>
        </form>

        {celebration ? (
          <div
            role="status"
            aria-live="polite"
            className="animate-fade-up flex items-center gap-2 rounded-xl border border-[#D4AF37] bg-gradient-to-r from-[#FFF6D6] via-[#FFE9A6] to-[#FFF6D6] px-3 py-2 text-[#6B4A0E] shadow-xs"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
            <p className="text-[12px] font-bold leading-snug tabular-nums">
              +{celebration.points.toLocaleString()} pts claimed!{' '}
              <span className="font-mono text-[#7A0918]">({celebration.code})</span>
            </p>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-3 py-2 text-[#8E0E22]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <p className="text-[12px] font-medium leading-snug break-words">{error}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
