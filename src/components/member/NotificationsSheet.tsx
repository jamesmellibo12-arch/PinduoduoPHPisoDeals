import { ArrowLeft, Bell, CheckCheck } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { type NotificationItem } from '../../types/domain';

interface NotificationsSheetProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

export function NotificationsSheet({
  open,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
}: NotificationsSheetProps) {
  useBackNavigation(open, onClose);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex h-dvh w-full max-w-[430px] flex-col overflow-hidden bg-[#FFFDF9] shadow-2xl"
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
            onClick={onClose}
            aria-label="Back"
            className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h2 id="notifications-title" className="font-display text-[17px] font-bold text-white truncate">
              Notifications
            </h2>
            <p className="text-[11px] text-[#FFF5E4]/85 tabular-nums">{unreadCount} unread</p>
          </div>
        </div>
        {unreadCount > 0 ? (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="press-tactile inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 text-[12px] font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Read all</span>
          </button>
        ) : null}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#F0EBE8] pb-[env(safe-area-inset-bottom)]">
          {notifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" aria-hidden="true" />}
              title="No notifications yet"
              description="Check-in rewards, order updates, and activity reviews will appear here."
            />
          ) : (
            notifications.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (!item.is_read) {
                    void onMarkRead(item.id);
                  }
                }}
                className={`block w-full px-5 py-4 text-left transition-colors cursor-pointer ${
                  item.is_read ? 'bg-white hover:bg-[#FAF9F8]' : 'bg-[#FDF8F2] hover:bg-[#FAF2E6]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-display text-[13px] font-semibold text-[#1A1615]">
                    {item.title}
                  </p>
                  {!item.is_read ? (
                    <span className="text-[11px] font-semibold text-[#B8142C] shrink-0">New</span>
                  ) : null}
                </div>
                <p className="mt-1 text-[13px] text-[#5E5552] leading-snug">{item.body}</p>
                <p className="mt-1.5 text-[11px] text-[#827874]">
                  {new Date(item.created_at).toLocaleString('en-PH', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </p>
              </button>
            ))
          )}
      </div>
    </div>
  );
}
