import { ArrowLeft, Bell, CheckCheck, X } from 'lucide-react';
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
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-title"
    >
      <div className="flex max-h-[85dvh] w-full flex-col rounded-t-3xl border-t border-[#E9E4E1] bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 rounded-t-3xl border-b border-[#E9E4E1] bg-white px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-[#DDD6D2] bg-white text-[#1A1615] hover:bg-[#FAF5EA] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h2 id="notifications-title" className="font-display text-[17px] font-bold text-[#1A1615] truncate">
                Notifications
              </h2>
              <p className="text-[12px] text-[#827874] tabular-nums">{unreadCount} unread</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FDF2F3] cursor-pointer"
              >
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                <span>Read all</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F1EE] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#F0EBE8]">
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
    </div>
  );
}
