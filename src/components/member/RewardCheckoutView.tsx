import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, MapPin, ShoppingBag, Truck } from 'lucide-react';
import { JntExpressBadge } from '../JntExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { SearchableSelect } from './SearchableSelect';
import {
  getBarangays,
  getCities,
  getProvinces,
  getRegions,
} from '../../data/phLocations';
import { getCategoryFulfillmentMeta } from '../../config/categoryMeta';
import { playRedeemSound } from '../../lib/soundEffects';
import { redeemPisoDealCod, redeemReward, saveShippingAddress } from '../../services/memberService';
import {
  COURIER_OPTIONS,
  DEFAULT_COURIER,
  PISO_DEAL_COINS_COST,
  type ProductVariant,
  type ProductWithDetails,
  type ShippingAddress,
  type UserProfile,
} from '../../types/domain';
import { type OrderSuccessData } from './OrderSuccessView';

interface RewardCheckoutViewProps {
  product: ProductWithDetails;
  chosenVariant: ProductVariant | null;
  coverImage: string | null;
  profile: UserProfile;
  addresses: ShippingAddress[];
  availablePoints: number;
  draft?: CheckoutDraft;
  onDraftChange?: (draft: CheckoutDraft) => void;
  onBack: () => void;
  onOrderSuccess: (order: OrderSuccessData) => void;
}

export interface CheckoutAddressForm {
  recipient_name: string;
  phone_number: string;
  region: string;
  province: string;
  city: string;
  barangay: string;
  street_address: string;
  postal_code: string;
}

export interface CheckoutDraft {
  sourceAddressId: string | null;
  form: CheckoutAddressForm;
  memberNote: string;
}

function addressToForm(
  addr: ShippingAddress | null | undefined,
  profile: UserProfile | null | undefined,
): CheckoutAddressForm {
  if (addr) {
    return {
      recipient_name: addr.recipient_name ?? '',
      phone_number: addr.phone_number ?? '',
      region: addr.region ?? '',
      province: addr.province ?? '',
      city: addr.city ?? '',
      barangay: addr.barangay ?? '',
      street_address: addr.street_address ?? '',
      postal_code: addr.postal_code ?? '',
    };
  }
  const fallbackName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
  return {
    recipient_name: fallbackName,
    phone_number: profile?.phone_number ?? '',
    region: '',
    province: '',
    city: '',
    barangay: '',
    street_address: '',
    postal_code: '',
  };
}

function formatShippingAddressString(form: CheckoutAddressForm): string {
  const parts = [
    form.recipient_name.trim(),
    form.phone_number.trim(),
    form.street_address.trim(),
    form.barangay.trim(),
    form.city.trim(),
    form.province.trim(),
    form.region.trim(),
    form.postal_code.trim(),
  ].filter(Boolean);
  return parts.join(', ');
}

function isFormEqualToAddress(form: CheckoutAddressForm, addr: ShippingAddress | null): boolean {
  if (!addr) return false;
  return (
    form.recipient_name.trim() === (addr.recipient_name ?? '').trim() &&
    form.phone_number.trim() === (addr.phone_number ?? '').trim() &&
    form.region.trim() === (addr.region ?? '').trim() &&
    form.province.trim() === (addr.province ?? '').trim() &&
    form.city.trim() === (addr.city ?? '').trim() &&
    form.barangay.trim() === (addr.barangay ?? '').trim() &&
    form.street_address.trim() === (addr.street_address ?? '').trim() &&
    form.postal_code.trim() === (addr.postal_code ?? '').trim()
  );
}

export function createInitialCheckoutDraft(
  addresses: ShippingAddress[],
  profile: UserProfile,
): CheckoutDraft {
  const safeList = Array.isArray(addresses) ? addresses : [];
  const defaultAddress = safeList.find((a) => a.is_default) ?? safeList[0] ?? null;
  return {
    sourceAddressId: defaultAddress?.id ?? null,
    form: addressToForm(defaultAddress, profile),
    memberNote: '',
  };
}

export function RewardCheckoutView({
  product,
  chosenVariant,
  coverImage,
  profile,
  addresses,
  availablePoints,
  draft,
  onDraftChange,
  onBack,
  onOrderSuccess,
}: RewardCheckoutViewProps) {
  const safeAddresses = Array.isArray(addresses) ? addresses : [];
  const defaultAddress = safeAddresses.find((a) => a.is_default) ?? safeAddresses[0] ?? null;

  const [localDraft, setLocalDraft] = useState<CheckoutDraft>(() =>
    createInitialCheckoutDraft(safeAddresses, profile),
  );
  const currentDraft = draft ?? localDraft;
  const updateDraft = (updater: (prev: CheckoutDraft) => CheckoutDraft) => {
    const next = updater(currentDraft);
    if (onDraftChange) {
      onDraftChange(next);
    } else {
      setLocalDraft(next);
    }
  };

  const { sourceAddressId, form, memberNote } = currentDraft;
  const setForm = (updater: (prev: CheckoutAddressForm) => CheckoutAddressForm) =>
    updateDraft((prev) => ({ ...prev, form: updater(prev.form) }));
  const setMemberNote = (value: string) =>
    updateDraft((prev) => ({ ...prev, memberNote: value }));

  const [selectedCourier, setSelectedCourier] = useState<string>(DEFAULT_COURIER);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const categoryMeta = getCategoryFulfillmentMeta(product?.category);
  const isPisoDeal = product?.category === 'piso_deal';
  const safeAvailablePoints =
    typeof availablePoints === 'number' && Number.isFinite(availablePoints)
      ? availablePoints
      : typeof profile?.available_points === 'number' && Number.isFinite(profile.available_points)
        ? profile.available_points
        : 0;
  const coinsBalance =
    typeof profile?.coins_balance === 'number' && Number.isFinite(profile.coins_balance)
      ? profile.coins_balance
      : 0;
  const basePointsPrice =
    typeof product?.points_price === 'number' && Number.isFinite(product.points_price)
      ? product.points_price
      : 0;
  const requiredPoints =
    typeof chosenVariant?.points_price_override === 'number' &&
    Number.isFinite(chosenVariant.points_price_override)
      ? chosenVariant.points_price_override
      : basePointsPrice;
  const requiredCoins = PISO_DEAL_COINS_COST;
  const variantLabel = chosenVariant?.label?.trim() || 'Default';
  const mainStock =
    typeof product?.stock === 'number' && Number.isFinite(product.stock) ? product.stock : 0;
  const isUnavailable = !product?.is_available || Boolean(product?.is_archived);
  const isSoldOut = mainStock <= 0;
  const canAfford = isPisoDeal
    ? coinsBalance >= requiredCoins
    : safeAvailablePoints >= requiredPoints;
  const shortfall = isPisoDeal
    ? Math.max(0, requiredCoins - coinsBalance)
    : Math.max(0, requiredPoints - safeAvailablePoints);
  const balanceAfter = isPisoDeal
    ? coinsBalance - requiredCoins
    : safeAvailablePoints - requiredPoints;
  const placeOrderDisabled = isUnavailable || isSoldOut || !canAfford || submitting;

  const selectedSourceAddress =
    sourceAddressId ? safeAddresses.find((a) => a.id === sourceAddressId) ?? null : null;

  const handleSelectSavedAddress = (addr: ShippingAddress) => {
    updateDraft((prev) => ({
      ...prev,
      sourceAddressId: addr.id,
      form: addressToForm(addr, profile),
    }));
    setErrorMsg(null);
  };

  const handlePlaceOrder = async () => {
    if (isUnavailable) {
      setErrorMsg('This product is currently unavailable.');
      return;
    }
    if (isSoldOut) {
      setErrorMsg('This item is currently sold out.');
      return;
    }
    if (!canAfford) {
      setErrorMsg(
        isPisoDeal
          ? `Need ${requiredCoins} Coins • Current balance: ${coinsBalance.toLocaleString()} Coins`
          : `Insufficient points — need ${shortfall.toLocaleString()} more pts.`,
      );
      return;
    }
    if (!form.recipient_name.trim() || !form.phone_number.trim()) {
      setErrorMsg('Recipient full name and contact phone number are required.');
      return;
    }
    if (!form.region.trim() || !form.province.trim() || !form.city.trim()) {
      setErrorMsg('Please select your Region, Province, and City / Municipality.');
      return;
    }
    if (!form.barangay.trim() || !form.street_address.trim()) {
      setErrorMsg('Please select a Barangay and enter your street / house no. / landmark.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      let shippingAddressId = selectedSourceAddress?.id ?? '';

      // If member added a new address OR edited any field, save/update shipping_addresses first
      if (!selectedSourceAddress || !isFormEqualToAddress(form, selectedSourceAddress)) {
        const addrRes = await saveShippingAddress(profile.id, {
          id: selectedSourceAddress?.id,
          label: selectedSourceAddress?.label || 'Home',
          recipient_name: form.recipient_name,
          phone_number: form.phone_number,
          region: form.region,
          province: form.province,
          city: form.city,
          barangay: form.barangay,
          street_address: form.street_address,
          postal_code: form.postal_code,
          is_default: selectedSourceAddress
            ? selectedSourceAddress.is_default
            : safeAddresses.length === 0,
        });

        if (addrRes.status !== 'success' || !addrRes.data) {
          setErrorMsg(addrRes.message ?? 'Could not save your shipping address.');
          return;
        }
        shippingAddressId = addrRes.data.id;
      }

      if (isPisoDeal) {
        const formattedAddress = formatShippingAddressString(form);
        const codResult = await redeemPisoDealCod({
          productId: product.id,
          variant: variantLabel,
          shippingAddress: formattedAddress,
          courier: selectedCourier,
        });

        if (codResult.status !== 'success' || !codResult.data) {
          setErrorMsg(
            codResult.message ?? 'Could not place your Piso Deal COD order. Please try again.',
          );
          return;
        }

        playRedeemSound();
        onOrderSuccess({
          orderNumber: codResult.data.order_number,
          productName: product.name,
          variantLabel,
          imageUrl: coverImage && !imgFailed ? coverImage : null,
          totalPoints: codResult.data.coins_used ?? requiredCoins,
          remainingBalance:
            typeof codResult.data.new_coins_balance === 'number'
              ? codResult.data.new_coins_balance
              : coinsBalance - requiredCoins,
          courier: selectedCourier,
          estimatedDelivery: categoryMeta.estimatedDelivery,
          priceLabel: categoryMeta.formatPrice(requiredPoints),
          origin: categoryMeta.origin,
          currencyLabel: 'Coins',
          paymentMethod: 'Cash on Delivery (₱40 payable to rider)',
        });
        return;
      }

      // Standard Rewards / Freebies flow — exact original redeem_reward RPC signature
      const result = await redeemReward({
        productId: product.id,
        variantId: chosenVariant?.id ?? null,
        quantity: 1,
        shippingAddressId,
        memberNote,
        estimatedDelivery: categoryMeta.estimatedDelivery,
      });

      if (result.status !== 'success' || !result.data) {
        setErrorMsg(result.message ?? 'Could not place your order.');
        return;
      }

      playRedeemSound();
      onOrderSuccess({
        orderNumber: result.data.order_number,
        productName: product.name,
        variantLabel: chosenVariant?.label ?? null,
        imageUrl: coverImage && !imgFailed ? coverImage : null,
        totalPoints: result.data.total_points,
        remainingBalance: result.data.new_balance,
        courier: DEFAULT_COURIER,
        estimatedDelivery: categoryMeta.estimatedDelivery,
        priceLabel: categoryMeta.formatPrice(requiredPoints),
        origin: categoryMeta.origin,
        currencyLabel: 'pts',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while placing your order. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col bg-[#FFF9F2] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-page-title"
    >
      {/* Sticky Top Crimson App Bar with Crisp White Back Button */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-white/15 bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#7A0918] px-3 py-2.5 text-white shadow-sm">
        <button
          type="button"
          disabled={submitting}
          onClick={onBack}
          aria-label="Back to product details"
          className="press-tactile inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm hover:bg-[#FFF5E4] disabled:opacity-50 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back</span>
        </button>

        <h1 id="checkout-page-title" className="truncate font-display text-[15px] font-bold text-white">
          Checkout
        </h1>

        <div className="rounded-full border border-[#F5D487]/50 bg-black/20 px-2.5 py-1 text-[11px] font-semibold text-[#FFF5E4] tabular-nums whitespace-nowrap">
          {isPisoDeal
            ? `${coinsBalance.toLocaleString()} coins`
            : `${safeAvailablePoints.toLocaleString()} pts`}
        </div>
      </header>

      {/* Scrollable Checkout Body */}
      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-3.5 py-4 pb-32 space-y-3.5">
        {/* Selected Item Card (Qty: 1 Static) */}
        <section className="flex items-center gap-3 rounded-2xl border border-[#E9D3A1] bg-white p-3.5 card-featured-gold">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EFE6DC] bg-[#F5F1EE]">
            {coverImage && !imgFailed ? (
              <img
                src={coverImage}
                alt={product.name}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                <ShoppingBag className="h-6 w-6" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-[14px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
              {product.name}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[#7A6F6B]">
              {chosenVariant ? (
                <>
                  <span>{chosenVariant.label}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span className="rounded bg-[#FAF5EA] border border-[#E8DAC0] px-1.5 py-0.5 text-[11px] font-bold text-[#7A5416]">
                Qty: 1
              </span>
            </div>
            <p className="mt-1 font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
              {categoryMeta.formatPrice(requiredPoints)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#6D6360]">{categoryMeta.origin}</p>
          </div>
        </section>

        {/* Auto-Filled Editable Shipping Form */}
        <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-3 card-elevated">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 font-display text-[14px] font-bold text-[#1A1615]">
              <MapPin className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
              <span>Shipping Address</span>
            </h2>
            <span className="text-[11px] font-medium text-[#827874]">
              {defaultAddress ? 'Auto-filled · Editable' : 'Enter delivery details'}
            </span>
          </div>

          {safeAddresses.length > 1 ? (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {safeAddresses.map((addr) => {
                const active = addr.id === sourceAddressId;
                return (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => handleSelectSavedAddress(addr)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C]'
                        : 'border-[#E5DDD5] bg-[#FAF8F6] text-[#5E5552]'
                    }`}
                  >
                    {addr.label}
                    {addr.is_default ? ' (Default)' : ''}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="space-y-3">
            <div>
              <label
                htmlFor="co-recipient"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Recipient Full Name *
              </label>
              <input
                id="co-recipient"
                type="text"
                value={form.recipient_name}
                onChange={(e) => setForm((p) => ({ ...p, recipient_name: e.target.value }))}
                placeholder="Juan Dela Cruz"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <div>
              <label
                htmlFor="co-phone"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Contact Phone Number *
              </label>
              <input
                id="co-phone"
                type="tel"
                inputMode="tel"
                value={form.phone_number}
                onChange={(e) => setForm((p) => ({ ...p, phone_number: e.target.value }))}
                placeholder="0917 123 4567"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <SearchableSelect
              label="Region *"
              value={form.region}
              options={getRegions()}
              placeholder="Select Region"
              onChange={(region) =>
                setForm((p) => ({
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
              value={form.province}
              options={getProvinces(form.region)}
              placeholder={form.region ? 'Select Province' : 'Choose region first'}
              disabled={!form.region}
              onChange={(province) =>
                setForm((p) => ({
                  ...p,
                  province,
                  city: '',
                  barangay: '',
                }))
              }
            />

            <SearchableSelect
              label="City / Municipality *"
              value={form.city}
              options={getCities(form.region, form.province)}
              placeholder={form.province ? 'Select City / Municipality' : 'Choose province first'}
              disabled={!form.province}
              onChange={(city) =>
                setForm((p) => ({
                  ...p,
                  city,
                  barangay: '',
                }))
              }
            />

            <SearchableSelect
              label="Barangay *"
              value={form.barangay}
              options={getBarangays(form.region, form.province, form.city)}
              placeholder={form.city ? 'Select Barangay' : 'Choose city first'}
              disabled={!form.city}
              onChange={(barangay) => setForm((p) => ({ ...p, barangay }))}
            />

            <div>
              <label
                htmlFor="co-street"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Street / House No. / Landmark *
              </label>
              <input
                id="co-street"
                type="text"
                value={form.street_address}
                onChange={(e) => setForm((p) => ({ ...p, street_address: e.target.value }))}
                placeholder="House no., street, subdivision, or landmark"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <div>
              <label
                htmlFor="co-postal"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Postal Code
              </label>
              <input
                id="co-postal"
                type="text"
                inputMode="numeric"
                value={form.postal_code}
                onChange={(e) => setForm((p) => ({ ...p, postal_code: e.target.value }))}
                placeholder="e.g. 6000"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <div>
              <label
                htmlFor="co-note"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Order / Delivery Note <span className="text-[#9A908C]">(optional)</span>
              </label>
              <textarea
                id="co-note"
                rows={2}
                value={memberNote}
                onChange={(e) => setMemberNote(e.target.value)}
                placeholder="Add delivery instructions or color reminder…"
                className="w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 py-2.5 text-[14px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>
          </div>
        </section>

        {/* Shipping Option: Courier selector for Piso Deals, Free J&T Express for Rewards */}
        <section
          aria-label="Shipping method"
          className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2.5 card-elevated"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-1.5 font-display text-[14px] font-bold text-[#1A1615]">
              <Truck className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
              <span>Shipping Option</span>
            </h2>
            <span className="text-[11px] font-medium text-[#827874]">
              {isPisoDeal ? 'Choose courier' : 'Pre-selected'}
            </span>
          </div>

          {isPisoDeal ? (
            <div className="space-y-2">
              {COURIER_OPTIONS.map((option) => {
                const isSelected = selectedCourier === option;
                const isJntOption = option.toLowerCase().includes('j&t');
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedCourier(option)}
                    className={`flex w-full items-start justify-between gap-3 rounded-xl border-2 p-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#1F7A5A] bg-[#F4FBF7]'
                        : 'border-[#E5DDD5] bg-white hover:border-[#B8142C]/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {isJntOption ? <JntExpressBadge compact /> : null}
                        <span className="font-display text-[13px] font-bold text-[#1A1615]">
                          {option}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-full border border-[#E6C782] bg-[#FFF8E6] px-2 py-0.5 text-[10px] font-bold text-[#7A5416]">
                          ₱40 Cash on Delivery
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E4E33]">
                          <Clock className="h-3 w-3 text-[#A97E2F]" aria-hidden="true" />
                          <span>{categoryMeta.estimatedDelivery}</span>
                        </span>
                      </div>
                    </div>
                    {isSelected ? (
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#1F7A5A]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              role="radio"
              aria-checked="true"
              tabIndex={0}
              className="flex items-start justify-between gap-3 rounded-xl border-2 border-[#1F7A5A] bg-[#F4FBF7] p-3"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <JntExpressBadge />
                  <span className="font-display text-[13px] font-bold text-[#1A1615]">
                    {DEFAULT_COURIER}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-[#A8DDC6] bg-gradient-to-r from-[#0F7B55] to-[#1A9A6B] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-xs">
                    Free Delivery
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E4E33]">
                    <Clock className="h-3 w-3 text-[#A97E2F]" aria-hidden="true" />
                    <span>{categoryMeta.estimatedDelivery}</span>
                  </span>
                </div>
                <p className="text-[11px] font-medium text-[#5E4E33]">{categoryMeta.origin}</p>
              </div>

              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-[#1F7A5A]"
                aria-hidden="true"
              />
            </div>
          )}
        </section>

        {/* Payment & Wallet Breakdown */}
        <section className="rounded-2xl border border-[#E8DAC0] bg-[#FAF5EA] p-4 space-y-2 text-[13px]">
          {isPisoDeal ? (
            <div className="mb-1 rounded-xl border border-[#E6C782] bg-[#FFF8E6] px-3 py-2 text-[12px] font-semibold text-[#7A5416]">
              Payment Method: <strong>Cash on Delivery (₱40 payable to rider)</strong>
            </div>
          ) : null}
          <div className="flex justify-between text-[#5E4E33]">
            <span>Item Total (Qty: 1)</span>
            <span className="font-display font-bold text-[#1A1615] tabular-nums">
              {isPisoDeal
                ? `₱40 COD · ${requiredCoins} Coins`
                : categoryMeta.formatPrice(requiredPoints)}
            </span>
          </div>
          <div className="flex justify-between text-[#5E4E33]">
            <span>Shipping ({isPisoDeal ? selectedCourier : DEFAULT_COURIER})</span>
            <span className="font-bold text-[#0F7B55]">
              {isPisoDeal ? 'Estimated 5–7 days' : 'Free Delivery'}
            </span>
          </div>
          <div className="flex justify-between text-[#5E4E33]">
            <span>{isPisoDeal ? 'Current Coins Balance' : 'Current Points Balance'}</span>
            <span className="font-semibold text-[#1A1615] tabular-nums">
              {isPisoDeal
                ? `${coinsBalance.toLocaleString()} Coins`
                : `${safeAvailablePoints.toLocaleString()} pts`}
            </span>
          </div>
          <div className="flex justify-between border-t border-[#E8DAC0] pt-2">
            <span className="font-semibold text-[#5E4E33]">
              {isPisoDeal ? 'Remaining Coins' : 'Remaining Points'}
            </span>
            <span
              className={`font-display font-extrabold tabular-nums ${
                canAfford ? 'text-[#1F7A5A]' : 'text-[#B8142C]'
              }`}
            >
              {canAfford
                ? isPisoDeal
                  ? `${balanceAfter.toLocaleString()} Coins`
                  : `${balanceAfter.toLocaleString()} pts`
                : isPisoDeal
                  ? `Need ${shortfall.toLocaleString()} more Coins`
                  : `Need ${shortfall.toLocaleString()} more pts`}
            </span>
          </div>
        </section>

        {/* Delivery Estimate */}
        <div className="flex items-start gap-2 rounded-2xl border border-[#E9D3A1] bg-[#FFFDF4] px-3.5 py-3 text-[12px] text-[#5E4E33]">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#A97E2F]" aria-hidden="true" />
          <span>
            <strong>{categoryMeta.estimatedDelivery}</strong> ({categoryMeta.origin}) — estimate
            only, not a guaranteed exact arrival date. Seller can update this estimate per order
            anytime.
          </span>
        </div>

        {errorMsg ? <StatusNotice tone="warning" message={errorMsg} /> : null}
      </main>

      {/* Fixed Bottom Place Order Action Bar */}
      <div className="fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-[#E9D3A1] bg-white/95 px-3.5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-md shadow-[0_-6px_24px_-12px_rgba(90,6,18,0.22)]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#7A6F6B] leading-tight">
              Qty: 1 · Total
            </p>
            <p className="font-display text-[17px] font-extrabold text-[#B8142C] tabular-nums leading-tight">
              {categoryMeta.formatPrice(requiredPoints)}
            </p>
            {!canAfford && !isUnavailable && !isSoldOut ? (
              <p className="text-[10px] font-semibold text-[#B8142C] leading-tight">
                {isPisoDeal
                  ? `Need ${requiredCoins} Coins • Current balance: ${coinsBalance.toLocaleString()} Coins`
                  : `Insufficient points — need ${shortfall.toLocaleString()} more pts`}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={placeOrderDisabled}
            onClick={() => void handlePlaceOrder()}
            className={`btn-shimmer-gold press-tactile min-h-[46px] shrink-0 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-6 text-[14px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer whitespace-nowrap ${
              placeOrderDisabled ? 'pointer-events-none opacity-60 from-[#B9B0AC] to-[#A69C98] shadow-none' : ''
            }`}
          >
            {submitting
              ? 'Placing Order…'
              : isUnavailable
                ? 'Unavailable'
                : isSoldOut
                  ? 'Sold Out'
                  : 'Place Order'}
          </button>
        </div>
      </div>
    </div>
  );
}
