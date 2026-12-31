import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, Search } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';

interface SearchableSelectProps {
  label: string;
  value: string;
  options: string[];
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

/**
 * Touch-friendly, scrollable, searchable dropdown modal selector designed for
 * mobile screens (360px–430px) and Facebook Lite / Messenger WebViews.
 */
export function SearchableSelect({
  label,
  value,
  options,
  placeholder,
  disabled = false,
  onChange,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useBackNavigation(open, () => setOpen(false));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, query]);

  const handleOpen = () => {
    if (disabled) return;
    setQuery('');
    setOpen(true);
  };

  return (
    <div>
      <span className="mb-1 block text-[12px] font-medium text-[#5E5552]">{label}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={handleOpen}
        className={`flex h-11 w-full items-center justify-between gap-2 rounded-xl border px-3.5 text-left text-[14px] transition-colors ${
          disabled
            ? 'border-[#E9E4E1] bg-[#FAF9F8] text-[#9A908C] cursor-not-allowed'
            : 'border-[#DDD6D2] bg-white text-[#1A1615] hover:border-[#B8142C]/60 cursor-pointer'
        }`}
      >
        <span className={`truncate ${value ? 'text-[#1A1615]' : 'text-[#9A908C]'}`}>
          {value || placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[#827874]" aria-hidden="true" />
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[80] mx-auto flex h-dvh w-full max-w-[430px] flex-col overflow-hidden bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-label={`Select ${label}`}
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h4 className="font-display text-[16px] font-bold text-white truncate">
              Select {label}
            </h4>
          </div>

          <div className="shrink-0 border-b border-[#F0EBE8] bg-white p-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#827874]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${label.toLowerCase()}…`}
                  className="h-10 w-full rounded-xl border border-[#DDD6D2] bg-[#FAF9F8] pl-9 pr-3 text-[14px] focus:border-[#B8142C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain divide-y divide-[#F4F0ED] pb-[env(safe-area-inset-bottom)]">
              {filtered.length === 0 ? (
                <p className="px-4 py-8 text-center text-[13px] text-[#827874]">
                  No matching {label.toLowerCase()} found.
                </p>
              ) : (
                filtered.map((option) => {
                  const selected = option === value;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => {
                        onChange(option);
                        setOpen(false);
                      }}
                      className={`flex min-h-[46px] w-full items-center justify-between px-4 py-2.5 text-left text-[14px] transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#FDF2F3] font-semibold text-[#B8142C]'
                          : 'text-[#1A1615] hover:bg-[#FAF7F5]'
                      }`}
                    >
                      <span className="truncate">{option}</span>
                      {selected ? (
                        <span className="text-[11px] font-semibold text-[#B8142C] shrink-0">
                          Selected
                        </span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
        </div>
      ) : null}
    </div>
  );
}
