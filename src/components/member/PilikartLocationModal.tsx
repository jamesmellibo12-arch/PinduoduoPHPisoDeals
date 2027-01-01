import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { PILIKART_LOCATIONS, type PilikartLocation } from '../../types/domain';
import { PilikartExpressBadge } from '../PilikartExpressBadge';

interface PilikartLocationModalProps {
  open: boolean;
  currentLocation?: PilikartLocation | null;
  onSelectLocation: (location: PilikartLocation) => void;
  onClose: () => void;
}

export function PilikartLocationModal({
  open,
  currentLocation,
  onSelectLocation,
  onClose,
}: PilikartLocationModalProps) {
  const [outsideAreaMessage, setOutsideAreaMessage] = useState(false);

  const handleClose = () => {
    setOutsideAreaMessage(false);
    onClose();
  };

  useBackNavigation(open, handleClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/55 px-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pilikart-location-title"
    >
      <div className="absolute inset-0" onClick={handleClose} aria-hidden="true" />
      <div className="relative z-10 w-full rounded-3xl border border-[#D4AF37] bg-[#FFFDF9] p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1.5">
            <PilikartExpressBadge compact />
            <h2
              id="pilikart-location-title"
              className="font-display text-[19px] font-extrabold leading-tight text-[#1A1615]"
            >
              Where is your delivery location?
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5DDD5] bg-white text-[#5E5552] hover:bg-[#FAF5EA] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {outsideAreaMessage ? (
          <div className="space-y-4 pt-1">
            <div className="rounded-2xl border border-[#E9D3A1] bg-[#FFF8E6] p-4 text-[13px] leading-relaxed text-[#5E4E33]">
              <p className="font-semibold text-[#6E0816]">Delivery area notice</p>
              <p className="mt-1">
                Pilikart Express currently delivers only to Piligayon, Balubal, and Kibaga.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOutsideAreaMessage(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white px-4 text-[13px] font-semibold text-[#1A1615] hover:bg-[#FAF5EA] cursor-pointer"
              >
                Choose Location
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] px-4 text-[13px] font-bold text-white hover:bg-[#990F23] cursor-pointer"
              >
                Okay
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <p className="text-[12px] text-[#5E5552]">
              Select your barangay below to browse the Pilikart Store with free same-day or next-day
              delivery. No points or tickets required.
            </p>

            <div className="grid grid-cols-1 gap-2">
              {PILIKART_LOCATIONS.map((loc) => {
                const isSelected = currentLocation === loc;
                return (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => {
                      setOutsideAreaMessage(false);
                      onSelectLocation(loc);
                    }}
                    className={`press-tactile flex min-h-[48px] w-full items-center justify-between rounded-2xl border-2 px-4 text-left text-[14px] font-bold transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#0F7B55] bg-[#EAF7F1] text-[#0B6243]'
                        : 'border-[#E9D3A1] bg-white text-[#1A1615] hover:border-[#B8142C] hover:bg-[#FFF9F2]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <MapPin
                        className={`h-4 w-4 shrink-0 ${
                          isSelected ? 'text-[#0F7B55]' : 'text-[#B8142C]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{loc}</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[#0F7B55]">
                      Free Delivery
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setOutsideAreaMessage(true)}
              className="min-h-[42px] w-full rounded-xl border border-[#E5DDD5] bg-[#FAF7F5] px-4 text-[12px] font-medium text-[#7A6F6B] hover:bg-[#F1ECE6] cursor-pointer"
            >
              I am not from these areas
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
