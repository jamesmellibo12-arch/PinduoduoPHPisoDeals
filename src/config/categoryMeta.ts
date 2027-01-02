import { isPromoCategory, type ProductCategory } from '../types/domain';

export interface CategoryFulfillmentMeta {
  label: string;
  origin: string;
  estimatedDelivery: string;
  courierLabel: string;
  isPesoPrice: boolean;
  formatPrice: (pointsPrice: number) => string;
}

export const PROMO_PRICE_LABEL = '₱45';
export const PROMO_ORIGIN = 'Ships from Manila';
export const PROMO_ESTIMATED_DELIVERY = 'Estimated 5–7 days';
export const PROMO_COURIER_ASSIGNED_LABEL = 'J&T Express / Flash Express • Assigned by Seller';

// Legacy exported aliases so untouched files never break
export const PISO_DEAL_PRICE_LABEL = PROMO_PRICE_LABEL;
export const PISO_DEAL_ORIGIN = PROMO_ORIGIN;
export const PISO_DEAL_ESTIMATED_DELIVERY = PROMO_ESTIMATED_DELIVERY;

export const REWARD_ORIGIN = 'Ships from China / Korea';
export const REWARD_ESTIMATED_DELIVERY = 'Estimated 30 days';

export const PROMO_PAYMENT_SUMMARY_LABEL =
  'Cash on Delivery: ₱45.00 (1 Ticket to unlock • Free Delivery via J&T / Flash Express, assigned by Seller)';
export const REWARD_PAYMENT_SUMMARY_LABEL =
  '₱0.00 Rider Delivery Payment (100 pts • Free Delivery)';

export function formatRewardsPaymentLabel(points?: number | null): string {
  const safePoints =
    typeof points === 'number' && Number.isFinite(points) && points > 0
      ? Math.round(points)
      : 100;
  return `₱0.00 Rider Delivery Payment (${safePoints.toLocaleString()} pts • Free Delivery)`;
}

export function getCategoryFulfillmentMeta(
  category: ProductCategory | string | null | undefined,
): CategoryFulfillmentMeta {
  if (isPromoCategory(category)) {
    return {
      label: 'Promo',
      origin: PROMO_ORIGIN,
      estimatedDelivery: PROMO_ESTIMATED_DELIVERY,
      courierLabel: PROMO_COURIER_ASSIGNED_LABEL,
      isPesoPrice: true,
      formatPrice: () => PROMO_PRICE_LABEL,
    };
  }

  if (category === 'freebie') {
    return {
      label: 'Freebie',
      origin: REWARD_ORIGIN,
      estimatedDelivery: REWARD_ESTIMATED_DELIVERY,
      courierLabel: 'J&T Express',
      isPesoPrice: false,
      formatPrice: (pointsPrice: number) => `${pointsPrice.toLocaleString()} pts`,
    };
  }

  return {
    label: 'Reward',
    origin: REWARD_ORIGIN,
    estimatedDelivery: REWARD_ESTIMATED_DELIVERY,
    courierLabel: 'J&T Express',
    isPesoPrice: false,
    formatPrice: (pointsPrice: number) => `${pointsPrice.toLocaleString()} pts`,
  };
}
