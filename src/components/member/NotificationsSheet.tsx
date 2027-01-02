import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  CheckCheck,
  ChevronRight,
  Package,
  Sparkles,
} from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { type NotificationItem } from '../../types/domain';
import { formatDeliveryAlertSummary } from './DeliveryAlertModal';

export type NotificationTargetTab = 'activities' | 'orders' | 'points';

interface NotificationsSheetProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onNavigateTarget?: (target: NotificationTargetTab) => void;
}

interface NotificationMeta {
  label: string;
  badgeClass: string;
  target?: NotificationTargetTab;
  ctaLabel?: string;
}

function getNotificationMeta(item: NotificationItem): NotificationMeta {
  const type = (item.type ?? '').toLowerCase();
  const titleAndBody = `${item.title} ${item.body}`.toLowerCase();

  if (type === 'activity_award' || type.includes('activity') || titleAndBody.includes('activity')) {
    return {
      label: 'Activity',
      badgeClass: 'border-[#E9D3A1] bg-[#FFF8EB] text-[#8A6520]',
      target: 'activities',
      ctaLabel: 'Open Photo & Video Tasks',
    };
  }

  if (
    type === 'delivery_alert' ||
    type.includes('order') ||
    titleAndBody.includes('order') ||
    titleAndBody.includes('tracking')
  ) {
    return {
      label: type === 'delivery_alert' ? 'Delivery' : 'Order',
      badgeClass: 'border-[#F2CDD2] bg-[#FDF2F3] text-[#8E0E22]',
      target: 'orders',
      ctaLabel: 'View My Orders',
    };
  }

  if (
    type.includes('point') ||
    type.includes('gift') ||
    type.includes('rank') ||
    titleAndBody.includes('points') ||
    titleAndBody.includes('gift code')
  ) {
    return {
      label: 'Points',
      badgeClass: 'border-[#BFE6D4] bg-[#F1FBF6] text-[#186A4D]',
      target: 'points',
      ctaLabel: 'Open Points & Ranks',
    };
  }

  return {
    label: 'Update',
    badgeClass: 'border-[#E4DDD7] bg-[#F8F5F2] text-[#5E5552]',
  };
}

function formatNotificationTime(iso: string): string {
  return new Date(iso).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function NotificationsSheet({
  open,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onNavigateTarget,
}: NotificationsSheetProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedId(null);
    }
  }, [open]);

  const handleBack = () => {
    if (selectedId) {
      setSelectedId(null);
      return;
    }
    onClose();
  };

  useBackNavigation(open, handleBack);

  if (!open) return null;

  const selected = selectedId ? notifications.find((n) => n.id === selectedId) ?? null : null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleOpenNotification = (item: NotificationItem) => {
    setSelectedId(item.id);
    if (!item.is_read) {
      void onMarkRead(item.id);
    }
  };

  const selectedMeta = selected ? getNotificationMeta(selected) : null;

  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-title"
    >
      <div
        className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
        style={{
          background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h2
              id="notifications-title"
              className="font-display text-[17px] font-bold text-white truncate"
            >
              {selected ? 'Notification Details' : 'Notifications'}
            </h2>
            <p className="text-[11px] text-[#FFF5E4]/85 tabular-nums truncate">
              {selected
                ? selectedMeta?.label ?? 'Update'
                : `${unreadCount} unread`}
            </p>
          </div>
        </div>
        {!selected && unreadCount > 0 ? (
          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            className="press-tactile inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 text-[12px] font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Read all</span>
          </button>
        ) : null}
      </div>

      {selected && selectedMeta ? (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 py-5 pb-28">
          <div className="rounded-2xl border border-[#E9D3A1] bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${selectedMeta.badgeClass}`}
              >
                {selectedMeta.target === 'orders' ? (
                  <Package className="h-3 w-3" aria-hidden="true" />
                ) : selectedMeta.target === 'points' ? (
                  <Award className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                )}
                {selectedMeta.label}
              </span>
              <span className="text-[11px] text-[#827874] tabular-nums">
                {formatNotificationTime(selected.created_at)}
              </span>
            </div>

            <h3 className="font-display text-[18px] font-bold leading-snug text-[#1A1615]">
              {selected.title}
            </h3>

            <div className="rounded-xl border border-[#F0E6DA] bg-[#FFFBF5] px-4 py-3.5 text-[14px] leading-relaxed text-[#3B3330] whitespace-pre-wrap break-words">
              {selected.type === 'delivery_alert'
                ? formatDeliveryAlertSummary(selected)
                : selected.body}
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              {selectedMeta.target && selectedMeta.ctaLabel && onNavigateTarget ? (
                <button
                  type="button"
                  onClick={() => onNavigateTarget(selectedMeta.target as NotificationTargetTab)}
                  className="press-tactile inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-4 text-[13px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
                >
                  <span>{selectedMeta.ctaLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="press-tactile inline-flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[#DDD6D2] bg-white px-4 text-[13px] font-semibold text-[#1A1615] hover:bg-[#FAF6F0] cursor-pointer"
              >
                Back to All Notifications
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y divide-y divide-[#F0EBE8] pb-28">
          {notifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" aria-hidden="true" />}
              title="No notifications yet"
              description="Check-in rewards, order updates, and activity reviews will appear here."
            />
          ) : (
            notifications.map((item) => {
              const meta = getNotificationMeta(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenNotification(item)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition-colors cursor-pointer ${
                    item.is_read
                      ? 'bg-white hover:bg-[#FAF9F8] active:bg-[#F5E9DA]'
                      : 'bg-[#FDF8F2] hover:bg-[#FAF2E6] active:bg-[#F5E9DA]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      {!item.is_read ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#B8142C]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#B8142C]" aria-hidden="true" />
                          New
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 font-display text-[13px] font-bold text-[#1A1615] leading-snug">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#5E5552] leading-snug line-clamp-2">
                      {item.type === 'delivery_alert'
                        ? formatDeliveryAlertSummary(item)
                        : item.body}
                    </p>
                    <p className="mt-1.5 text-[11px] text-[#827874] tabular-nums">
                      {formatNotificationTime(item.created_at)}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#A99E9A]" aria-hidden="true" />
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
