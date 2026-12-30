import { BookOpen } from 'lucide-react';
import { type DailyVerse } from '../../types/domain';

interface DailyVerseCardProps {
  verse: DailyVerse | null;
}

/**
 * Tasteful Christian Bible Verse of the Day card.
 * Intentionally hidden when `verse_text` is empty so no placeholder scripture is invented.
 */
export function DailyVerseCard({ verse }: DailyVerseCardProps) {
  if (!verse || !verse.verse_text.trim()) {
    return null;
  }

  return (
    <section
      aria-label="Bible Verse of the Day"
      className="animate-fade-up relative overflow-hidden rounded-2xl border border-[#D4AF37] bg-[#FFF9EE] p-4 card-elevated"
    >
      <div
        className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(212,175,55,0.16) 0%, transparent 70%)',
        }}
        aria-hidden="true"
      />
      <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.12em] text-[#8F6B1F]">
        <BookOpen className="h-4 w-4 text-[#B8922A]" aria-hidden="true" />
        <span>VERSE OF THE DAY</span>
      </div>

      <blockquote className="mt-3 font-serif text-[16px] italic leading-relaxed text-[#2C2418]">
        &ldquo;{verse.verse_text.trim()}&rdquo;
      </blockquote>

      {verse.reference.trim() ? (
        <p className="mt-2 font-display text-[13px] font-bold text-[#8F6B1F]">
          — {verse.reference.trim()}
        </p>
      ) : null}

      {verse.reflection.trim() ? (
        <p className="mt-3 border-t border-[#E8D9B0] pt-3 text-[13px] leading-relaxed text-[#5C4E37]">
          {verse.reflection.trim()}
        </p>
      ) : null}
    </section>
  );
}
