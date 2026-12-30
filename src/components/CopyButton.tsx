import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { playCopySound } from '../lib/soundEffects';

interface CopyButtonProps {
  value: string;
  label?: string;
}

/**
 * One-tap copy button with fallback for older Facebook Lite / Messenger WebViews
 * where `navigator.clipboard` may be unavailable.
 */
export function CopyButton({ value, label = 'Copy' }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const el = document.createElement('textarea');
        el.value = value;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        ok = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      playCopySound();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={`Copy ${label}`}
      className="press-tactile inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#E3D6C3] bg-white px-2 text-[11px] font-medium text-[#5E5552] hover:border-[#B8142C]/50 hover:text-[#B8142C] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-[#1F7A5A]" aria-hidden="true" />
          <span className="text-[#1F7A5A]">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" aria-hidden="true" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
