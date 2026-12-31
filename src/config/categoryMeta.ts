import { type ProductCategory } from '../types/domain';

export interface CategoryFulfillmentMeta {
  label: string;
  origin: string;
  estimatedDelivery: string;
  isPesoPrice: boolean;
  formatPrice: (pointsPrice: number) => string;
}

export const PISO_DEAL_PRICE_LABEL = '₱40';
export const PISO_DEAL_ORIGIN = 'Ships from Manila';
export const PISO_DEAL_ESTIMATED_DELIVERY = 'Estimated 5–7 days';

export const REWARD_ORIGIN = 'Ships from China / Korea';
export const REWARD_ESTIMATED_DELIVERY = 'Estimated 30 days';

export function getCategoryFulfillmentMeta(
  category: ProductCategory | null | undefined,
): CategoryFulfillmentMeta {
  if (category === 'piso_deal') {
    return {
      label: 'Piso Deal',
      origin: PISO_DEAL_ORIGIN,
      estimatedDelivery: PISO_DEAL_ESTIMATED_DELIVERY,
      isPesoPrice: true,
      formatPrice: () => PISO_DEAL_PRICE_LABEL,
    };
  }

  if (category === 'freebie') {
    return {
      label: 'Freebie',
      origin: REWARD_ORIGIN,
      estimatedDelivery: REWARD_ESTIMATED_DELIVERY,
      isPesoPrice: false,
      formatPrice: (pointsPrice: number) => `${pointsPrice.toLocaleString()} pts`,
    };
  }

  return {
    label: 'Reward',
    origin: REWARD_ORIGIN,
    estimatedDelivery: REWARD_ESTIMATED_DELIVERY,
    isPesoPrice: false,
    formatPrice: (pointsPrice: number) => `${pointsPrice.toLocaleString()} pts`,
  };
}
