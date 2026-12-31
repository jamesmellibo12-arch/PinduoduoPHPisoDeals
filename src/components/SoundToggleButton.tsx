import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  getSoundEnabled,
  playCopySound,
  setSoundEnabled,
  subscribeSoundPreference,
} from '../lib/soundEffects';

interface SoundToggleButtonProps {
  tone?: 'dark' | 'light';
}

export function SoundToggleButton({ tone = 'dark' }: SoundToggleButtonProps) {
  const [enabled, setEnabled] = useState<boolean>(() => getSoundEnabled());

  useEffect(() => {
    return subscribeSoundPreference(setEnabled);
  }, []);

  const handleToggle = () => {
    const next = !enabled;
    setSoundEnabled(next);
    if (next) {
      playCopySound();
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={enabled ? 'Mute music and sound effects' : 'Enable music and sound effects'}
      aria-pressed={enabled}
      title={enabled ? 'Sound & Music: On' : 'Sound & Music: Off'}
      className={`press-tactile flex h-10 w-10 items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
        tone === 'light'
          ? 'text-white/85 hover:bg-white/15 hover:text-white'
          : 'text-[#5E5552] hover:bg-[#F5EDE4] hover:text-[#1A1615]'
      }`}
    >
      {enabled ? (
        <Volume2 className="h-[18px] w-[18px]" aria-hidden="true" />
      ) : (
        <VolumeX className="h-[18px] w-[18px] opacity-75" aria-hidden="true" />
      )}
    </button>
  );
}
