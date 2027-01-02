import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, BookOpen, Cake, CheckCircle2, LogOut, MapPin, MessageSquareQuote, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { AvatarDisplay } from '../AvatarDisplay';
import { AvatarPickerModal } from '../AvatarPickerModal';
import { EmptyState } from '../EmptyState';
import { LeadershipBadge } from '../LeadershipBadge';
import { ProfileIdentityEditor } from '../ProfileIdentityEditor';
import { StatusNotice } from '../StatusNotice';
import { TicketBadge } from '../TicketBadge';
import { SearchableSelect } from './SearchableSelect';
import {
  resolveDisplayNameWithLeadership,
  resolveLeadershipInfo,
} from '../../config/leadership';
import { formatPhoneDisplay } from '../../config/phoneAuth';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  getBarangays,
  getCities,
  getProvinces,
  getRegions,
} from '../../data/phLocations';
import {
  deleteShippingAddress,
  fetchFreshProfileRow,
  saveShippingAddress,
} from '../../services/memberService';
import { TicketHistoryList } from './TicketHistoryList';
import {
  type CoinsLedgerRow,
  type PointsLedgerRow,
  type ShippingAddress,
  type TicketLedgerRow,
  type UserProfile,
} from '../../types/domain';
import { formatBirthdayDisplay } from '../../utils/formatBirthday';

interface MemberProfileViewProps {
  profile: UserProfile;
  addresses: ShippingAddress[];
  ledger?: PointsLedgerRow[];
  coinsLedger?: CoinsLedgerRow[];
  ticketLedger?: TicketLedgerRow[];
  loadingLedger?: boolean;
  onProfileSynced: (profile: UserProfile) => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onAddressesChanged: () => Promise<void>;
  onLogout: () => Promise<void>;
  onAddressFormOpenChange?: (open: boolean) => void;
}

const EMPTY_ADDRESS = {
  id: undefined as string | undefined,
  label: 'Home',
  recipient_name: '',
  phone_number: '',
  region: '',
  province: '',
  city: '',
  barangay: '',
  street_address: '',
  postal_code: '',
  is_default: true,
};

export function MemberProfileView({
  profile,
  addresses,
  ledger = [],
  ticketLedger = [],
  loadingLedger = false,
  onProfileSynced,
  onProfileUpdated,
  onAddressesChanged,
  onLogout,
  onAddressFormOpenChange,
}: MemberProfileViewProps) {
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const [profileSyncError, setProfileSyncError] = useState<string | null>(null);
  const [walletTab, setWalletTab] = useState<'points' | 'tickets'>('points');

  useBackNavigation(addressFormOpen && !savingAddress, () => setAddressFormOpen(false), 20);
  useBackNavigation(editProfileOpen, () => setEditProfileOpen(false), 20);

  useEffect(() => {
    onAddressFormOpenChange?.(addressFormOpen || editProfileOpen);
  }, [addressFormOpen, editProfileOpen, onAddressFormOpenChange]);

  useEffect(() => {
    return () => {
      onAddressFormOpenChange?.(false);
    };
  }, [onAddressFormOpenChange]);

  const rawProfileName = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim();
  const profileDisplayName = resolveDisplayNameWithLeadership({
    phoneNumber: profile.phone_number,
    rawName: rawProfileName,
  });
  const profileLeadership = resolveLeadershipInfo({
    phoneNumber: profile.phone_number,
    fullName: rawProfileName,
  });

  const onProfileSyncedRef = useRef(onProfileSynced);
  useEffect(() => {
    onProfileSyncedRef.current = onProfileSynced;
  }, [onProfileSynced]);

  // Always fetch fresh row from public.profiles whenever the Profile page mounts
  useEffect(() => {
    let active = true;
    setProfileSyncError(null);
    void fetchFreshProfileRow(profile.id).then((res) => {
      if (!active) return;
      if (res.status === 'success' && res.data) {
        onProfileSyncedRef.current(res.data);
      } else if (res.message) {
        setProfileSyncError(res.message);
      }
    });
    return () => {
      active = false;
    };
  }, [profile.id]);

  // Auto-dismiss brief "Avatar saved" confirmation
  useEffect(() => {
    if (!avatarNotice) return;
    const timer = window.setTimeout(() => setAvatarNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [avatarNotice]);

  const openNewAddress = () => {
    setAddressForm({
      ...EMPTY_ADDRESS,
      recipient_name: `${profile.first_name} ${profile.last_name}`.trim(),
      phone_number: profile.phone_number ?? '',
      is_default: addresses.length === 0,
    });
    setAddressError(null);
    setAddressFormOpen(true);
  };

  const openEditAddress = (addr: ShippingAddress) => {
    setAddressForm({
      id: addr.id,
      label: addr.label,
      recipient_name: addr.recipient_name,
      phone_number: addr.phone_number,
      region: addr.region,
      province: addr.province,
      city: addr.city,
      barangay: addr.barangay,
      street_address: addr.street_address,
      postal_code: addr.postal_code,
      is_default: addr.is_default,
    });
    setAddressError(null);
    setAddressFormOpen(true);
  };

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    setAddressError(null);

    if (!addressForm.recipient_name.trim() || !addressForm.phone_number.trim()) {
      setAddressError('Recipient name and contact phone are required.');
      return;
    }
    if (!addressForm.region.trim() || !addressForm.province.trim() || !addressForm.city.trim()) {
      setAddressError('Please select your Region, Province, and City / Municipality.');
      return;
    }
    if (!addressForm.barangay.trim() || !addressForm.street_address.trim()) {
      setAddressError('Please select a Barangay and enter your street / house no. / landmark.');
      return;
    }

    setSavingAddress(true);
    try {
      const result = await saveShippingAddress(profile.id, addressForm);
      if (result.status !== 'success') {
        setAddressError(result.message ?? 'Could not save shipping address.');
        return;
      }
      setAddressFormOpen(false);
      await onAddressesChanged();
    } finally {
      setSavingAddress(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    const result = await deleteShippingAddress(id);
    if (result.status === 'success') {
      await onAddressesChanged();
    }
  };

  return (
    <div className="space-y-4">
      <div className="animate-fade-up space-y-3 rounded-2xl border border-[#E9D3A1] bg-[#FFFDF9] p-4 card-featured-gold">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => setAvatarModalOpen(true)}
            aria-label="Change avatar or upload profile photo"
            title="Tap to change avatar"
            className="group relative shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8142C] cursor-pointer"
          >
            <AvatarDisplay
              name={profileDisplayName}
              avatarUrl={profile.avatar_url}
              avatarPreset={profile.avatar_preset}
              avatarVersion={profile.updated_at}
              sizeClass="h-16 w-16"
              textClass="text-[20px]"
              ringClass="ring-2 ring-[#F5B301] transition-transform group-hover:scale-105"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#B8142C] text-white shadow-sm group-hover:bg-[#990F23]"
            >
              <Pencil className="h-3 w-3" />
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A97E2F]">
              {profileLeadership?.isCeo ? 'Official Leadership' : 'Verified Member Account'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-display text-[17px] font-bold text-[#1A1615] truncate">
                {profileDisplayName}
              </p>
              {profileLeadership ? <LeadershipBadge info={profileLeadership} size="xs" /> : null}
            </div>
            <p className="text-[12px] text-[#5E5552] tabular-nums">
              {formatPhoneDisplay(profile.phone_number)}
            </p>
          </div>
        </div>

        {/* Compact Profile Details (Birthday, Hobbies, Bio, Favorite Bible Verse) */}
        {formatBirthdayDisplay(profile.birthday) ||
        profile.hobbies?.trim() ||
        profile.bio?.trim() ||
        profile.favorite_verse?.trim() ? (
          <div className="w-full grid grid-cols-1 gap-2 border-t border-[#F0E6D8] pt-3">
            {formatBirthdayDisplay(profile.birthday) ? (
              <div className="flex items-center gap-2 text-[12px] text-[#4C3E26]">
                <Cake className="h-3.5 w-3.5 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                <span className="font-semibold text-[#7A5416]">Birthday:</span>
                <span>{formatBirthdayDisplay(profile.birthday)}</span>
              </div>
            ) : null}
            {profile.hobbies?.trim() ? (
              <div className="flex items-start gap-2 text-[12px] text-[#4C3E26]">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                <span className="shrink-0 font-semibold text-[#7A5416]">Hobbies:</span>
                <span className="min-w-0 break-words">{profile.hobbies.trim()}</span>
              </div>
            ) : null}
            {profile.bio?.trim() ? (
              <div className="flex items-start gap-2 text-[12px] text-[#4C3E26]">
                <MessageSquareQuote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                <span className="shrink-0 font-semibold text-[#7A5416]">Bio:</span>
                <span className="min-w-0 break-words">{profile.bio.trim()}</span>
              </div>
            ) : null}
            {profile.favorite_verse?.trim() ? (
              <div className="flex items-start gap-2 rounded-xl border border-[#F0E2C6] bg-[#FFF8EB] px-3 py-2 text-[12px] text-[#5C3F14]">
                <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B8142C]" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="font-semibold text-[#7A5416]">Favorite Bible Verse: </span>
                  <span className="italic break-words">{profile.favorite_verse.trim()}</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Edit Profile Directly Beside Sign Out */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setEditProfileOpen(true)}
            className="btn-shimmer-gold press-tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#FFE28A] bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] px-3 text-[13px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit Profile</span>
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="press-tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#E9D3A1] bg-[#FFF9EE] px-3 text-[13px] font-semibold text-[#8E0E22] hover:bg-[#FDF2F3] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Separate Points & Tickets Wallets */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-[#E9D3A1] bg-gradient-to-br from-[#A61127] to-[#7A0918] p-3.5 text-white shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#F2D58A]">
            Points Balance
          </p>
          <p className="mt-1 font-display text-[22px] font-bold leading-none tabular-nums">
            {Number(profile?.available_points ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[10px] text-[#FFF5E4]/80">For Rewards items</p>
        </div>

        <TicketBadge count={Number(profile?.ticket_balance ?? 0)} />
      </div>

      {/* Compact Wallet History (Points History & Ticket History) */}
      <section className="overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
        <div className="flex flex-col gap-2.5 border-b border-[#EFE6DC] px-4 py-3">
          <h3 className="font-display text-[14px] font-bold text-[#1A1615]">Wallet History</h3>
          <div
            role="tablist"
            aria-label="Wallet history"
            className="grid grid-cols-2 gap-1 rounded-xl border border-[#E9DFD5] bg-[#FAF4EB] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={walletTab === 'points'}
              onClick={() => setWalletTab('points')}
              className={`min-h-[36px] rounded-lg px-2 text-[12px] font-semibold transition-colors cursor-pointer ${
                walletTab === 'points'
                  ? 'bg-[#B8142C] text-white'
                  : 'text-[#5E5552] hover:bg-white hover:text-[#1A1615]'
              }`}
            >
              Points History
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={walletTab === 'tickets'}
              onClick={() => setWalletTab('tickets')}
              className={`min-h-[36px] rounded-lg px-2 text-[12px] font-semibold transition-colors cursor-pointer ${
                walletTab === 'tickets'
                  ? 'bg-[#B8142C] text-white'
                  : 'text-[#5E5552] hover:bg-white hover:text-[#1A1615]'
              }`}
            >
              Ticket History
            </button>
          </div>
        </div>

        <div className="max-h-[300px] overflow-y-auto overscroll-y-contain">
          {walletTab === 'points' ? (
            loadingLedger ? (
              <div className="px-4 py-7 text-center text-[13px] text-[#827874]">
                Loading points history…
              </div>
            ) : ledger.length === 0 ? (
              <p className="px-4 py-7 text-center text-[12px] text-[#827874]">
                No points transactions yet.
              </p>
            ) : (
              <div className="divide-y divide-[#F0EBE8]">
                {ledger.slice(0, 30).map((row) => (
                  <div
                    key={row.id}
                    className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-[#FAF9F8]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[#1A1615] leading-snug">
                        {row.reason}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#7A6F6B] tabular-nums">
                        {row.prev_balance.toLocaleString()} → {row.new_balance.toLocaleString()} pts
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#9A908C] tabular-nums">
                        {new Date(row.created_at).toLocaleString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-display text-[13px] font-extrabold tabular-nums whitespace-nowrap ${
                        row.amount >= 0 ? 'text-[#1F7A5A]' : 'text-[#B8142C]'
                      }`}
                    >
                      {row.amount >= 0
                        ? `+${row.amount.toLocaleString()} pts`
                        : `${row.amount.toLocaleString()} pts`}
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : (
            <TicketHistoryList rows={ticketLedger} loading={loadingLedger} compact />
          )}
        </div>
      </section>

      {avatarNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[#BFE6D4] bg-[#F1FBF6] px-4 py-2.5 text-[13px] font-semibold text-[#186A4D]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{avatarNotice}</span>
        </div>
      ) : null}

      {profileSyncError ? <StatusNotice tone="warning" message={profileSyncError} /> : null}

      {/* Edit Profile Modal (Photo uploader, cartoon avatar picker, and profile fields) */}
      {editProfileOpen ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Profile"
        >
          <header className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#F5B301]/50 bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] px-3.5 py-3 text-white">
            <button
              type="button"
              onClick={() => setEditProfileOpen(false)}
              aria-label="Back to Profile"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#680715] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[16px] font-bold text-white truncate">
                Edit Profile
              </h3>
              <p className="text-[11px] text-[#FFE28A] truncate">
                Photo, cartoon avatar, bio &amp; favorite verse
              </p>
            </div>
          </header>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 py-4 pb-[max(24px,env(safe-area-inset-bottom))]">
            <ProfileIdentityEditor
              profile={profile}
              onProfileUpdated={(updated) => {
                onProfileUpdated(updated);
                setAvatarNotice('Profile saved!');
              }}
              heading="Account & Public Profile Card"
            />
          </div>
        </div>
      ) : null}

      <AvatarPickerModal
        open={avatarModalOpen}
        profile={profile}
        onClose={() => setAvatarModalOpen(false)}
        onSaved={(updated, notice) => {
          setProfileSyncError(null);
          setAvatarNotice(notice);
          onProfileUpdated(updated);
        }}
      />

      {/* Shipping Addresses */}
      <section className="rounded-2xl border border-[#E9E4E1] bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-[#E9E4E1] px-5 py-4">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-[#1A1615]">
              Shipping Addresses
            </h3>
            <p className="text-[12px] text-[#827874]">Required when redeeming rewards.</p>
          </div>
          <button
            type="button"
            onClick={openNewAddress}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1A1615] px-3.5 text-[12px] font-semibold text-white hover:bg-[#352F2D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Address</span>
          </button>
        </div>

        {addresses.length === 0 ? (
          <EmptyState
            icon={<MapPin className="h-5 w-5" aria-hidden="true" />}
            title="No shipping addresses saved"
            description="Add your delivery address so you can redeem Promo, Freebies, and Rewards."
            compact
          />
        ) : (
          <div className="divide-y divide-[#F0EBE8]">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="flex flex-col gap-3 px-4 py-4"
              >
                <div className="min-w-0 text-[13px]">
                  <p className="font-display font-bold text-[#1A1615]">
                    {addr.label}
                    {addr.is_default ? (
                      <span className="ml-2 text-[11px] font-semibold text-[#B8142C]">Default</span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-[#1A1615]">
                    {addr.recipient_name} · {addr.phone_number}
                  </p>
                  <p className="mt-0.5 text-[#5E5552]">
                    {[
                      addr.street_address,
                      addr.barangay,
                      addr.city,
                      addr.province,
                      addr.region,
                      addr.postal_code,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditAddress(addr)}
                    aria-label="Edit address"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9E4E1] text-[#5E5552] hover:border-[#1A1615] hover:text-[#1A1615] cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAddress(addr.id)}
                    aria-label="Delete address"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9E4E1] text-[#B8142C] hover:bg-[#FDF2F3] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {addressFormOpen ? (
        <form
          onSubmit={handleSaveAddress}
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={() => setAddressFormOpen(false)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[16px] font-bold text-white truncate">
                {addressForm.id ? 'Edit Shipping Address' : 'New Shipping Address'}
              </h3>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate">
                Used for J&amp;T Express free delivery
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-4 pt-3 pb-28 space-y-3.5">

            <div className="grid grid-cols-1 gap-3">
              <input
                type="text"
                value={addressForm.label}
                onChange={(e) => setAddressForm((p) => ({ ...p, label: e.target.value }))}
                placeholder="Label (Home, Office)"
                className="h-11 rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
              />
              <input
                type="text"
                value={addressForm.recipient_name}
                onChange={(e) => setAddressForm((p) => ({ ...p, recipient_name: e.target.value }))}
                placeholder="Recipient full name *"
                className="h-11 rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
              />
              <input
                type="tel"
                value={addressForm.phone_number}
                onChange={(e) => setAddressForm((p) => ({ ...p, phone_number: e.target.value }))}
                placeholder="Contact phone *"
                className="h-11 rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
              />

              <SearchableSelect
                label="Region *"
                value={addressForm.region}
                options={getRegions()}
                placeholder="Select Region"
                onChange={(region) =>
                  setAddressForm((p) => ({
                    ...p,
                    region,
                    province: '',
                    city: '',
                    barangay: '',
                  }))
                }
              />

              <SearchableSelect
                label="Province *"
                value={addressForm.province}
                options={getProvinces(addressForm.region)}
                placeholder={addressForm.region ? 'Select Province' : 'Choose region first'}
                disabled={!addressForm.region}
                onChange={(province) =>
                  setAddressForm((p) => ({
                    ...p,
                    province,
                    city: '',
                    barangay: '',
                  }))
                }
              />

              <SearchableSelect
                label="City / Municipality *"
                value={addressForm.city}
                options={getCities(addressForm.region, addressForm.province)}
                placeholder={addressForm.province ? 'Select City / Municipality' : 'Choose province first'}
                disabled={!addressForm.province}
                onChange={(city) =>
                  setAddressForm((p) => ({
                    ...p,
                    city,
                    barangay: '',
                  }))
                }
              />

              <SearchableSelect
                label="Barangay *"
                value={addressForm.barangay}
                options={getBarangays(addressForm.region, addressForm.province, addressForm.city)}
                placeholder={addressForm.city ? 'Select Barangay' : 'Choose city first'}
                disabled={!addressForm.city}
                onChange={(barangay) => setAddressForm((p) => ({ ...p, barangay }))}
              />

              <input
                type="text"
                value={addressForm.street_address}
                onChange={(e) => setAddressForm((p) => ({ ...p, street_address: e.target.value }))}
                placeholder="Street / House No. / Delivery Landmark *"
                className="h-11 rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
              />

              <input
                type="text"
                value={addressForm.postal_code}
                onChange={(e) => setAddressForm((p) => ({ ...p, postal_code: e.target.value }))}
                placeholder="Postal code"
                className="h-11 rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[#5E5552]">
              <input
                type="checkbox"
                checked={addressForm.is_default}
                onChange={(e) => setAddressForm((p) => ({ ...p, is_default: e.target.checked }))}
                className="h-4 w-4 accent-[#B8142C]"
              />
              <span>Set as default shipping address</span>
            </label>

            {addressError ? <StatusNotice tone="warning" message={addressError} /> : null}
          </div>

          <div className="shrink-0 border-t border-[#E9DFD5] bg-white/95 backdrop-blur-sm px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-6px_18px_-12px_rgba(90,20,28,0.18)]">
            <button
              type="submit"
              disabled={savingAddress}
              className="press-tactile min-h-[46px] w-full rounded-xl bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-4 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 transition-all cursor-pointer"
            >
              {savingAddress ? 'Saving…' : 'Save Shipping Address'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
