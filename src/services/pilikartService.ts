import {
  compressImageFile,
  formatBytes,
  PRODUCT_MAX_DIMENSION,
} from '../lib/imageCompression';
import { getSupabaseClient } from '../lib/supabase/client';
import {
  type PilikartCartItem,
  type PilikartLocation,
  type PilikartOrder,
  type PilikartOrderCartItem,
  type PilikartOrderStatus,
  type PilikartPaymentMethod,
  type PilikartProduct,
  type ServiceResult,
} from '../types/domain';
import { sanitizeExternalUrl } from '../utils/urlSafety';

export const PILIKART_MAX_PHOTOS = 5;

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { supabase: null, error: 'Supabase is not configured.' };
  }
  return { supabase, error: null };
}

function isMissingTableError(error: { code?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205';
}

function formatDbError(error: { code?: string; message?: string }, fallback: string): string {
  const code = error.code ? `${error.code}: ` : '';
  return `${code}${error.message || fallback}`;
}

function toStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeCartItems(raw: unknown): PilikartOrderCartItem[] | null {
  if (!Array.isArray(raw)) return null;
  const items: PilikartOrderCartItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : 'Pilikart Item';
    items.push({
      product_id: String(rec.product_id ?? ''),
      name,
      price_php: Number.isFinite(Number(rec.price_php)) ? Math.max(0, Number(rec.price_php)) : 0,
      quantity: Number.isFinite(Number(rec.quantity)) ? Math.max(1, Math.floor(Number(rec.quantity))) : 1,
      color: typeof rec.color === 'string' && rec.color.trim() ? rec.color.trim() : null,
      size: typeof rec.size === 'string' && rec.size.trim() ? rec.size.trim() : null,
      image_url: sanitizeExternalUrl(typeof rec.image_url === 'string' ? rec.image_url : null),
    });
  }
  return items.length > 0 ? items : null;
}

function normalizePilikartProduct(raw: Record<string, unknown>): PilikartProduct {
  const rawPhotos =
    Array.isArray(raw.photo_urls) && raw.photo_urls.length > 0
      ? raw.photo_urls
      : Array.isArray(raw.images)
        ? raw.images
        : [];
  const photos = toStringArray(rawPhotos)
    .map((u) => sanitizeExternalUrl(u))
    .filter((u): u is string => Boolean(u))
    .slice(0, PILIKART_MAX_PHOTOS);

  const rawBadge =
    typeof raw.badge_label === 'string' && raw.badge_label.trim() ? raw.badge_label.trim() : null;
  const rawOriginalPrice = Number(raw.original_price_php);
  const originalPricePhp =
    raw.original_price_php !== null &&
    raw.original_price_php !== undefined &&
    raw.original_price_php !== '' &&
    Number.isFinite(rawOriginalPrice) &&
    rawOriginalPrice > 0
      ? rawOriginalPrice
      : null;

  return {
    id: String(raw.id ?? ''),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Pilikart Item',
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
    price_php: Number.isFinite(Number(raw.price_php)) ? Math.max(0, Number(raw.price_php)) : 0,
    original_price_php: originalPricePhp,
    badge_label: rawBadge,
    stock: Number.isFinite(Number(raw.stock)) ? Math.max(0, Math.floor(Number(raw.stock))) : 0,
    rating: Number.isFinite(Number(raw.rating))
      ? Math.min(5, Math.max(0, Number(raw.rating)))
      : 5,
    sold_count: Number.isFinite(Number(raw.sold_count))
      ? Math.max(0, Math.floor(Number(raw.sold_count)))
      : 0,
    photo_urls: photos,
    colors: toStringArray(raw.colors),
    sizes: toStringArray(raw.sizes),
    is_active: raw.is_active !== false,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

function normalizePilikartOrder(raw: Record<string, unknown>): PilikartOrder {
  return {
    id: String(raw.id ?? ''),
    order_number:
      typeof raw.order_number === 'string' && raw.order_number.trim()
        ? raw.order_number.trim()
        : null,
    user_id: String(raw.user_id ?? ''),
    product_id: typeof raw.product_id === 'string' ? raw.product_id : null,
    product_name:
      typeof raw.product_name === 'string' && raw.product_name.trim()
        ? raw.product_name.trim()
        : 'Pilikart Product',
    product_image: sanitizeExternalUrl(
      typeof raw.product_image === 'string' ? raw.product_image : null,
    ),
    unit_price_php: Number.isFinite(Number(raw.unit_price_php))
      ? Math.max(0, Number(raw.unit_price_php))
      : 0,
    quantity: Number.isFinite(Number(raw.quantity))
      ? Math.max(1, Math.floor(Number(raw.quantity)))
      : 1,
    total_php: Number.isFinite(Number(raw.total_php)) ? Math.max(0, Number(raw.total_php)) : 0,
    color: typeof raw.color === 'string' && raw.color.trim() ? raw.color.trim() : null,
    size: typeof raw.size === 'string' && raw.size.trim() ? raw.size.trim() : null,
    cart_items: normalizeCartItems(raw.cart_items),
    location: typeof raw.location === 'string' ? raw.location : '',
    recipient_name: typeof raw.recipient_name === 'string' ? raw.recipient_name : '',
    phone_number: typeof raw.phone_number === 'string' ? raw.phone_number : '',
    street_address: typeof raw.street_address === 'string' ? raw.street_address : '',
    payment_method:
      typeof raw.payment_method === 'string' ? raw.payment_method : 'Cash on Delivery',
    status: typeof raw.status === 'string' ? raw.status : 'Pending',
    gcash_proof_url: sanitizeExternalUrl(
      typeof raw.gcash_proof_url === 'string' ? raw.gcash_proof_url : null,
    ),
    cancel_reason:
      typeof raw.cancel_reason === 'string' && raw.cancel_reason.trim()
        ? raw.cancel_reason.trim()
        : null,
    cancelled_at:
      typeof raw.cancelled_at === 'string' && raw.cancelled_at.trim()
        ? raw.cancelled_at
        : null,
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

const PILIKART_PRODUCT_SELECT_ALL_NEW =
  'id, name, description, price_php, original_price_php, badge_label, stock, rating, sold_count, photo_urls, images, colors, sizes, is_active, created_at, updated_at';

const PILIKART_PRODUCT_SELECT_PHOTO_URLS_NEW =
  'id, name, description, price_php, original_price_php, badge_label, stock, rating, sold_count, photo_urls, colors, sizes, is_active, created_at, updated_at';

const PILIKART_PRODUCT_SELECT_IMAGES_NEW =
  'id, name, description, price_php, original_price_php, badge_label, stock, rating, sold_count, images, colors, sizes, is_active, created_at, updated_at';

const PILIKART_PRODUCT_SELECT_BOTH =
  'id, name, description, price_php, stock, rating, sold_count, photo_urls, images, colors, sizes, is_active, created_at, updated_at';

const PILIKART_PRODUCT_SELECT_PHOTO_URLS =
  'id, name, description, price_php, stock, rating, sold_count, photo_urls, colors, sizes, is_active, created_at, updated_at';

const PILIKART_PRODUCT_SELECT_IMAGES =
  'id, name, description, price_php, stock, rating, sold_count, images, colors, sizes, is_active, created_at, updated_at';

const PILIKART_ORDER_SELECT_WITH_CANCELLED =
  'id, order_number, user_id, product_id, product_name, product_image, unit_price_php, quantity, total_php, color, size, cart_items, location, recipient_name, phone_number, street_address, payment_method, status, gcash_proof_url, cancel_reason, cancelled_at, note, created_at, updated_at';

const PILIKART_ORDER_SELECT_WITH_CART =
  'id, order_number, user_id, product_id, product_name, product_image, unit_price_php, quantity, total_php, color, size, cart_items, location, recipient_name, phone_number, street_address, payment_method, status, gcash_proof_url, cancel_reason, note, created_at, updated_at';

const PILIKART_ORDER_SELECT_FULL =
  'id, order_number, user_id, product_id, product_name, product_image, unit_price_php, quantity, total_php, color, size, location, recipient_name, phone_number, street_address, payment_method, status, gcash_proof_url, cancel_reason, note, created_at, updated_at';

const PILIKART_ORDER_SELECT_NO_CANCEL_REASON =
  'id, order_number, user_id, product_id, product_name, product_image, unit_price_php, quantity, total_php, color, size, location, recipient_name, phone_number, street_address, payment_method, status, gcash_proof_url, note, created_at, updated_at';

const PILIKART_ORDER_SELECT_BASE =
  'id, order_number, user_id, product_id, product_name, product_image, unit_price_php, quantity, total_php, color, size, location, recipient_name, phone_number, street_address, payment_method, status, note, created_at, updated_at';

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist/i.test(error.message ?? '');
}

export async function fetchPilikartProducts(options?: {
  includeInactive?: boolean;
}): Promise<ServiceResult<PilikartProduct[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const selectCandidates = [
    PILIKART_PRODUCT_SELECT_ALL_NEW,
    PILIKART_PRODUCT_SELECT_PHOTO_URLS_NEW,
    PILIKART_PRODUCT_SELECT_IMAGES_NEW,
    PILIKART_PRODUCT_SELECT_BOTH,
    PILIKART_PRODUCT_SELECT_PHOTO_URLS,
    PILIKART_PRODUCT_SELECT_IMAGES,
  ];

  let rows: Record<string, unknown>[] | null = null;
  let dbError: { code?: string; message?: string } | null = null;

  for (const selectStr of selectCandidates) {
    let query = supabase
      .from('pilikart_products')
      .select(selectStr)
      .order('created_at', { ascending: false });

    if (!options?.includeInactive) {
      query = query.eq('is_active', true);
    }

    const res = await query;
    rows = (res.data as unknown as Record<string, unknown>[] | null) ?? null;
    dbError = res.error;
    if (!dbError || !isMissingColumnError(dbError)) {
      break;
    }
  }

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: [],
        message: 'Table public.pilikart_products is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load Pilikart Store products.'),
    };
  }

  return {
    status: 'success',
    data: (rows ?? []).map((row) => normalizePilikartProduct(row)),
  };
}

export async function uploadPilikartPhoto(
  adminId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (!file.type.startsWith('image/')) {
    return {
      status: 'error',
      data: null,
      message: 'Please choose a valid photo (JPG, PNG, or WebP).',
    };
  }

  let uploadBlob: Blob;
  let mimeType: string;
  let fileName: string;
  let summary: string;

  try {
    const compressed = await compressImageFile(file, {
      maxDimension: PRODUCT_MAX_DIMENSION,
    });
    uploadBlob = compressed.blob;
    mimeType = compressed.mimeType;
    fileName = `pilikart/${adminId}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${compressed.fileName}`;
    summary = `Compressed ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.formatLabel}, ≤900px)`;
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not compress photo.',
    };
  }

  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(fileName, uploadBlob, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '31536000',
    });

  if (uploadError) {
    const code = (uploadError as { code?: string }).code;
    return {
      status: 'error',
      data: null,
      message: `${code ? `${code}: ` : ''}${uploadError.message || 'Could not upload photo.'}`,
    };
  }

  const { data: pubData } = supabase.storage.from('media').getPublicUrl(fileName);
  const safeUrl = sanitizeExternalUrl(pubData?.publicUrl ?? null);
  if (!safeUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Upload succeeded, but public URL could not be resolved.',
    };
  }

  return { status: 'success', data: { url: safeUrl, summary } };
}

export async function adminSavePilikartProduct(params: {
  id?: string;
  name: string;
  description: string;
  price_php: number;
  original_price_php?: number | null;
  badge_label?: string | null;
  stock: number;
  rating: number;
  sold_count: number;
  photo_urls: string[];
  colors: string[];
  sizes: string[];
  is_active: boolean;
}): Promise<ServiceResult<PilikartProduct>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanPhotos = params.photo_urls
    .map((u) => sanitizeExternalUrl(u))
    .filter((u): u is string => Boolean(u))
    .slice(0, PILIKART_MAX_PHOTOS);

  const normalizedOriginalPrice =
    typeof params.original_price_php === 'number' &&
    Number.isFinite(params.original_price_php) &&
    params.original_price_php > 0
      ? params.original_price_php
      : null;
  const normalizedBadgeLabel =
    typeof params.badge_label === 'string' && params.badge_label.trim()
      ? params.badge_label.trim()
      : null;

  const basePayload: Record<string, unknown> = {
    name: params.name.trim(),
    description: params.description.trim(),
    price_php: Math.max(0, Number(params.price_php) || 0),
    original_price_php: normalizedOriginalPrice,
    badge_label: normalizedBadgeLabel,
    stock: Math.max(0, Math.floor(Number(params.stock) || 0)),
    rating: Math.min(5, Math.max(0, Number(params.rating) || 5)),
    sold_count: Math.max(0, Math.floor(Number(params.sold_count) || 0)),
    photo_urls: cleanPhotos,
    images: cleanPhotos,
    colors: params.colors.map((c) => c.trim()).filter(Boolean),
    sizes: params.sizes.map((s) => s.trim()).filter(Boolean),
    is_active: Boolean(params.is_active),
    updated_at: new Date().toISOString(),
  };

  const omitKeys = (obj: Record<string, unknown>, keys: string[]) =>
    Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

  const buildSelectForPayload = (payload: Record<string, unknown>): string => {
    const cols = [
      'id',
      'name',
      'description',
      'price_php',
      ...('original_price_php' in payload ? ['original_price_php'] : []),
      ...('badge_label' in payload ? ['badge_label'] : []),
      'stock',
      'rating',
      'sold_count',
      ...('photo_urls' in payload ? ['photo_urls'] : []),
      ...('images' in payload ? ['images'] : []),
      'colors',
      'sizes',
      'is_active',
      'created_at',
      'updated_at',
    ];
    return cols.join(', ');
  };

  // Write all optional columns; strip each missing column individually on 42703/PGRST204.
  let currentPayload: Record<string, unknown> = { ...basePayload };
  const optionalCols = ['images', 'photo_urls', 'original_price_php', 'badge_label'] as const;
  let rowData: Record<string, unknown> | null = null;
  let dbError: { code?: string; message?: string } | null = null;

  for (let attempt = 0; attempt <= optionalCols.length; attempt += 1) {
    const query = params.id
      ? supabase.from('pilikart_products').update(currentPayload).eq('id', params.id)
      : supabase.from('pilikart_products').insert(currentPayload);
    const res = await query.select(buildSelectForPayload(currentPayload)).single();
    rowData = (res.data as unknown as Record<string, unknown> | null) ?? null;
    dbError = res.error;
    if (!dbError || !isMissingColumnError(dbError)) {
      break;
    }

    const msg = dbError.message ?? '';
    const matched = optionalCols.filter((col) => col in currentPayload && new RegExp(`\\b${col}\\b`, 'i').test(msg));
    if (matched.length > 0) {
      currentPayload = omitKeys(currentPayload, matched);
      continue;
    }

    // Generic 42703 without column name in message: drop next remaining optional column
    const nextToDrop = optionalCols.find((col) => col in currentPayload);
    if (!nextToDrop) break;
    currentPayload = omitKeys(currentPayload, [nextToDrop]);
  }

  if (dbError || !rowData) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message: 'Table public.pilikart_products is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError ?? {}, 'Could not save Pilikart product.'),
    };
  }

  return {
    status: 'success',
    data: normalizePilikartProduct(rowData),
  };
}

export async function adminDeletePilikartProduct(id: string): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase.from('pilikart_products').delete().eq('id', id);
  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: isMissingTableError(dbError)
        ? 'Table public.pilikart_products is not created yet in Supabase.'
        : formatDbError(dbError, 'Could not delete Pilikart product.'),
    };
  }

  return { status: 'success', data: null };
}

export async function uploadGcashProofPhoto(
  userId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (!file.type.startsWith('image/')) {
    return {
      status: 'error',
      data: null,
      message: 'Please select a valid GCash receipt image (JPG, PNG, or WebP).',
    };
  }

  let uploadBlob: Blob;
  let mimeType: string;
  let fileName: string;
  let summary: string;

  try {
    const compressed = await compressImageFile(file, {
      maxDimension: PRODUCT_MAX_DIMENSION,
    });
    uploadBlob = compressed.blob;
    mimeType = compressed.mimeType;
    fileName = `gcash-proofs/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${compressed.fileName}`;
    summary = `Receipt ready: ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.formatLabel}, ≤900px)`;
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not compress GCash receipt photo.',
    };
  }

  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(fileName, uploadBlob, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '31536000',
    });

  if (uploadError) {
    const code = (uploadError as { code?: string }).code;
    return {
      status: 'error',
      data: null,
      message: `${code ? `${code}: ` : ''}${uploadError.message || 'Could not upload GCash receipt photo.'}`,
    };
  }

  const { data: pubData } = supabase.storage.from('media').getPublicUrl(fileName);
  const safeUrl = sanitizeExternalUrl(pubData?.publicUrl ?? null);
  if (!safeUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Upload succeeded, but receipt image URL could not be resolved.',
    };
  }

  return { status: 'success', data: { url: safeUrl, summary } };
}

export async function placePilikartOrder(params: {
  userId: string;
  product?: PilikartProduct | null;
  cartItems?: PilikartCartItem[];
  quantity: number;
  color: string | null;
  size: string | null;
  location: PilikartLocation;
  recipientName: string;
  phoneNumber: string;
  streetAddress: string;
  paymentMethod: PilikartPaymentMethod;
  gcashProofUrl?: string | null;
  note?: string;
}): Promise<ServiceResult<PilikartOrder>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safeProofUrl = sanitizeExternalUrl(params.gcashProofUrl ?? null);
  if (params.paymentMethod === 'GCash' && !safeProofUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Please upload a valid GCash receipt proof photo before placing your order.',
    };
  }

  const normalizedCartItems: PilikartOrderCartItem[] =
    params.cartItems && params.cartItems.length > 0
      ? params.cartItems.map((item) => ({
          product_id: item.product_id,
          name: item.name,
          price_php: Math.max(0, Number(item.price_php) || 0),
          quantity: Math.max(1, Math.floor(item.quantity || 1)),
          color: item.color?.trim() || null,
          size: item.size?.trim() || null,
          image_url: sanitizeExternalUrl(item.image_url),
        }))
      : params.product
        ? [
            {
              product_id: params.product.id,
              name: params.product.name,
              price_php: Math.max(0, Number(params.product.price_php) || 0),
              quantity: Math.max(1, Math.floor(params.quantity || 1)),
              color: params.color?.trim() || null,
              size: params.size?.trim() || null,
              image_url: sanitizeExternalUrl(params.product.photo_urls[0] ?? null),
            },
          ]
        : [];

  if (normalizedCartItems.length === 0) {
    return {
      status: 'error',
      data: null,
      message: 'No items selected for checkout.',
    };
  }

  const firstItem = normalizedCartItems[0];
  const totalQuantity = normalizedCartItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalPhp = normalizedCartItems.reduce((sum, item) => sum + item.price_php * item.quantity, 0);
  const unitPrice =
    normalizedCartItems.length === 1
      ? firstItem.price_php
      : totalQuantity > 0
        ? Math.round((totalPhp / totalQuantity) * 100) / 100
        : 0;
  const productName =
    normalizedCartItems.length === 1
      ? firstItem.name
      : `${firstItem.name} (+${normalizedCartItems.length - 1} more)`;
  const orderNumber = `PK-${Date.now().toString(36).toUpperCase()}`;
  const initialStatus: PilikartOrderStatus =
    params.paymentMethod === 'GCash' ? 'Payment Pending' : 'Pending';

  const insertPayload: Record<string, unknown> = {
    order_number: orderNumber,
    user_id: params.userId,
    product_id: firstItem.product_id || null,
    product_name: productName,
    product_image: firstItem.image_url ?? null,
    unit_price_php: unitPrice,
    quantity: totalQuantity,
    total_php: totalPhp,
    color: normalizedCartItems.length === 1 ? firstItem.color : null,
    size: normalizedCartItems.length === 1 ? firstItem.size : null,
    cart_items: normalizedCartItems,
    location: params.location,
    recipient_name: params.recipientName.trim(),
    phone_number: params.phoneNumber.trim(),
    street_address: params.streetAddress.trim(),
    payment_method: params.paymentMethod,
    status: initialStatus,
    note: params.note?.trim() || null,
  };

  if (safeProofUrl) {
    insertPayload.gcash_proof_url = safeProofUrl;
  }

  const selectCandidates = [
    PILIKART_ORDER_SELECT_WITH_CART,
    PILIKART_ORDER_SELECT_FULL,
    PILIKART_ORDER_SELECT_NO_CANCEL_REASON,
    PILIKART_ORDER_SELECT_BASE,
  ];
  let payloadToInsert: Record<string, unknown> = { ...insertPayload };
  let rowData: Record<string, unknown> | null = null;
  let dbError: { code?: string; message?: string } | null = null;

  for (let i = 0; i < selectCandidates.length; i += 1) {
    const selectStr = selectCandidates[i];
    const res = await supabase
      .from('pilikart_orders')
      .insert(payloadToInsert)
      .select(selectStr)
      .single();
    rowData = (res.data as unknown as Record<string, unknown> | null) ?? null;
    dbError = res.error;
    if (!dbError || !isMissingColumnError(dbError)) {
      break;
    }
    const msg = dbError.message ?? '';
    if (/cart_items/i.test(msg)) {
      delete payloadToInsert.cart_items;
    } else if (/gcash_proof_url/i.test(msg)) {
      delete payloadToInsert.gcash_proof_url;
    }
  }

  if (dbError || !rowData) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message: 'Table public.pilikart_orders is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError ?? {}, 'Could not place Pilikart Store order.'),
    };
  }

  const normalized = normalizePilikartOrder(rowData);
  if (!normalized.cart_items || normalized.cart_items.length === 0) {
    normalized.cart_items = normalizedCartItems;
  }

  return {
    status: 'success',
    data: normalized,
  };
}

export async function fetchMyPilikartOrders(
  userId: string,
): Promise<ServiceResult<PilikartOrder[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const selectCandidates = [
    PILIKART_ORDER_SELECT_WITH_CANCELLED,
    PILIKART_ORDER_SELECT_WITH_CART,
    PILIKART_ORDER_SELECT_FULL,
    PILIKART_ORDER_SELECT_NO_CANCEL_REASON,
    PILIKART_ORDER_SELECT_BASE,
  ];
  let rows: Record<string, unknown>[] | null = null;
  let dbError: { code?: string; message?: string } | null = null;

  for (const selectStr of selectCandidates) {
    const res = await supabase
      .from('pilikart_orders')
      .select(selectStr)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    rows = (res.data as unknown as Record<string, unknown>[] | null) ?? null;
    dbError = res.error;
    if (!dbError || !isMissingColumnError(dbError)) {
      break;
    }
  }

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return { status: 'success', data: [] };
    }
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load Pilikart Store orders.'),
    };
  }

  return {
    status: 'success',
    data: (rows ?? []).map((row) => normalizePilikartOrder(row)),
  };
}

export async function adminFetchPilikartOrders(): Promise<ServiceResult<PilikartOrder[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const selectCandidates = [
    PILIKART_ORDER_SELECT_WITH_CANCELLED,
    PILIKART_ORDER_SELECT_WITH_CART,
    PILIKART_ORDER_SELECT_FULL,
    PILIKART_ORDER_SELECT_NO_CANCEL_REASON,
    PILIKART_ORDER_SELECT_BASE,
  ];
  let rows: Record<string, unknown>[] | null = null;
  let dbError: { code?: string; message?: string } | null = null;

  for (const selectStr of selectCandidates) {
    const res = await supabase
      .from('pilikart_orders')
      .select(selectStr)
      .order('created_at', { ascending: false });
    rows = (res.data as unknown as Record<string, unknown>[] | null) ?? null;
    dbError = res.error;
    if (!dbError || !isMissingColumnError(dbError)) {
      break;
    }
  }

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: [],
        message: 'Table public.pilikart_orders is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load Pilikart orders.'),
    };
  }

  return {
    status: 'success',
    data: (rows ?? []).map((row) => normalizePilikartOrder(row)),
  };
}

export async function adminUpdatePilikartOrderStatus(
  orderId: string,
  status: PilikartOrderStatus,
  cancelReason?: string,
  sellerNote?: string,
): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const trimmedReason = cancelReason?.trim() || '';
  const trimmedNote = sellerNote?.trim() || '';

  const payload: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (trimmedNote) {
    payload.note = trimmedNote;
  }
  if (status === 'Cancelled') {
    payload.cancelled_at = new Date().toISOString();
    if (trimmedReason) {
      payload.cancel_reason = trimmedReason;
    }
  }

  const combinedNote =
    status === 'Cancelled' && trimmedReason
      ? trimmedNote
        ? `${trimmedNote} | Cancelled: ${trimmedReason}`
        : `Cancelled: ${trimmedReason}`
      : trimmedNote;

  const isMissingForceRpc = (err: { code?: string | null; message?: string | null } | null) => {
    if (!err) return false;
    const code = (err.code ?? '').toUpperCase();
    const msg = err.message ?? '';
    return (
      code === 'PGRST202' ||
      code === '42883' ||
      /could not find the function.*seller_force_update_order/i.test(msg) ||
      /function .*seller_force_update_order.* does not exist/i.test(msg)
    );
  };

  const extractForceUpdatedRows = (data: unknown): number | null => {
    const row = Array.isArray(data) ? data[0] : data;
    if (typeof row === 'number' && Number.isFinite(row)) return row;
    if (row && typeof row === 'object') {
      const rec = row as Record<string, unknown>;
      if (typeof rec.updated_rows === 'number' && Number.isFinite(rec.updated_rows)) {
        return rec.updated_rows;
      }
      if (typeof rec.updated_rows === 'string' && /^\d+$/.test(rec.updated_rows.trim())) {
        return Number(rec.updated_rows.trim());
      }
    }
    return null;
  };

  const { data: forceData, error: forceError } = await supabase.rpc(
    'seller_force_update_order',
    {
      p_source_table: 'pilikart_orders',
      p_order_id: orderId,
      p_status: status,
      p_courier: 'Pilikart Express',
      p_tracking_number: null,
      p_note: combinedNote || null,
    },
  );

  let forceSucceeded = false;
  if (!forceError) {
    const updatedCount = extractForceUpdatedRows(forceData);
    if (updatedCount === 0) {
      return {
        status: 'error',
        data: null,
        message:
          'Pilikart order update failed (updated_rows = 0). No matching row was updated in public.pilikart_orders.',
      };
    }
    forceSucceeded = true;
    // Best-effort sync of optional cancel_reason / cancelled_at fields
    if (status === 'Cancelled') {
      const cancelMeta: Record<string, unknown> = {
        cancelled_at: new Date().toISOString(),
      };
      if (trimmedReason) cancelMeta.cancel_reason = trimmedReason;
      const { error: metaErr } = await supabase
        .from('pilikart_orders')
        .update(cancelMeta)
        .eq('id', orderId);
      if (metaErr && !isMissingColumnError(metaErr)) {
        console.warn('Optional Pilikart cancel metadata warning:', metaErr);
      }
    }
  } else if (!isMissingForceRpc(forceError)) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(
        forceError,
        'Could not update Pilikart order status via seller_force_update_order.',
      ),
    };
  }

  if (!forceSucceeded) {
    let { data: updatedRows, error: dbError } = await supabase
      .from('pilikart_orders')
      .update(payload)
      .eq('id', orderId)
      .select('id');

    if (dbError && isMissingColumnError(dbError)) {
      const fallbackPayload: Record<string, unknown> = {
        status,
        updated_at: new Date().toISOString(),
      };
      const msg = dbError.message ?? '';
      if (status === 'Cancelled') {
        if (!/cancelled_at/i.test(msg)) {
          fallbackPayload.cancelled_at = new Date().toISOString();
        }
        if (trimmedReason) {
          if (/cancel_reason/i.test(msg)) {
            fallbackPayload.note = trimmedNote
              ? `${trimmedNote} | Cancelled: ${trimmedReason}`
              : `Cancelled: ${trimmedReason}`;
          } else {
            fallbackPayload.cancel_reason = trimmedReason;
          }
        }
      }
      if (trimmedNote && !('note' in fallbackPayload)) {
        fallbackPayload.note = trimmedNote;
      }
      let retry = await supabase
        .from('pilikart_orders')
        .update(fallbackPayload)
        .eq('id', orderId)
        .select('id');
      if (retry.error && isMissingColumnError(retry.error)) {
        const minimalPayload: Record<string, unknown> = {
          status,
          updated_at: new Date().toISOString(),
        };
        if (status === 'Cancelled' && trimmedReason) {
          minimalPayload.note = trimmedNote
            ? `${trimmedNote} | Cancelled: ${trimmedReason}`
            : `Cancelled: ${trimmedReason}`;
        } else if (trimmedNote) {
          minimalPayload.note = trimmedNote;
        }
        retry = await supabase
          .from('pilikart_orders')
          .update(minimalPayload)
          .eq('id', orderId)
          .select('id');
      }
      updatedRows = retry.data;
      dbError = retry.error;
    }

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: isMissingTableError(dbError)
          ? 'Table public.pilikart_orders is not created yet in Supabase.'
          : formatDbError(dbError, 'Could not update Pilikart order status.'),
      };
    }

    if (!updatedRows || updatedRows.length === 0) {
      return {
        status: 'error',
        data: null,
        message: 'RLS/UPDATE blocked: no rows were updated in public.pilikart_orders.',
      };
    }
  }

  // Insert deduplicated delivery_alert notification so member sees an instant pop-up
  try {
    let { data: orderRow, error: orderReadErr } = await supabase
      .from('pilikart_orders')
      .select('user_id, product_name, product_image, order_number, note, cancel_reason')
      .eq('id', orderId)
      .maybeSingle();

    if (orderReadErr && isMissingColumnError(orderReadErr)) {
      const retryOrder = await supabase
        .from('pilikart_orders')
        .select('user_id, product_name, product_image, order_number, note')
        .eq('id', orderId)
        .maybeSingle();
      orderRow = retryOrder.data as typeof orderRow;
      orderReadErr = retryOrder.error;
    }

    if (orderReadErr) {
      console.warn('Could not read Pilikart order for delivery_alert:', orderReadErr);
    }

    const userId = typeof orderRow?.user_id === 'string' ? orderRow.user_id : null;
    if (userId) {
      const cutoffIso = new Date(Date.now() - 15_000).toISOString();
      let hasRefIdColumn = true;
      let { data: recentAlerts, error: dedupErr } = await supabase
        .from('notifications')
        .select('id, body')
        .eq('user_id', userId)
        .eq('type', 'delivery_alert')
        .eq('ref_id', orderId)
        .eq('is_read', false)
        .gte('created_at', cutoffIso)
        .limit(5);

      if (dedupErr && isMissingColumnError(dedupErr)) {
        hasRefIdColumn = false;
        const fallbackDedup = await supabase
          .from('notifications')
          .select('id, body')
          .eq('user_id', userId)
          .eq('type', 'delivery_alert')
          .eq('is_read', false)
          .gte('created_at', cutoffIso)
          .limit(10);
        recentAlerts = fallbackDedup.data;
        dedupErr = fallbackDedup.error;
      }

      if (dedupErr) {
        console.warn('Could not check recent Pilikart delivery_alert rows:', dedupErr);
      }

      const alreadySent = (recentAlerts ?? []).some((row) => {
        if (typeof row.body !== 'string') return false;
        try {
          const parsed = JSON.parse(row.body) as { status?: string; order_id?: string };
          if (parsed.status !== status) return false;
          if (!hasRefIdColumn && parsed.order_id && parsed.order_id !== orderId) return false;
          return true;
        } catch {
          return false;
        }
      });

      if (!alreadySent) {
        const isAlarm =
          status === 'On the Way' ||
          status === 'Out for Delivery' ||
          status === 'Delivered';
        const productTitle =
          typeof orderRow?.product_name === 'string' && orderRow.product_name.trim()
            ? orderRow.product_name.trim()
            : 'Pilikart Store Order';
        const productPhoto = sanitizeExternalUrl(
          typeof orderRow?.product_image === 'string' ? orderRow.product_image : null,
        );
        const orderNumber =
          typeof orderRow?.order_number === 'string' && orderRow.order_number.trim()
            ? orderRow.order_number.trim()
            : orderId.slice(0, 8).toUpperCase();
        const sellerNoteText =
          trimmedNote ||
          trimmedReason ||
          (typeof orderRow?.note === 'string' && orderRow.note.trim() ? orderRow.note.trim() : null);

        const title =
          status === 'On the Way'
            ? `On the Way: ${productTitle}`
            : status === 'Out for Delivery'
              ? `Out for Delivery: ${productTitle}`
              : status === 'Delivered'
                ? `Order Delivered: ${productTitle}`
                : `Order Update (${status}): ${orderNumber}`;

        const insertPayload: Record<string, unknown> = {
          user_id: userId,
          type: 'delivery_alert',
          title,
          body: JSON.stringify({
            order_id: orderId,
            status,
            is_alarm: isAlarm,
            product_title: productTitle,
            product_photo: productPhoto,
            courier: 'Pilikart Express',
            seller_note: sellerNoteText,
            source_table: 'pilikart_orders',
          }),
          is_read: false,
        };
        if (hasRefIdColumn) {
          insertPayload.ref_id = orderId;
        }

        let { error: notifyInsertErr } = await supabase
          .from('notifications')
          .insert(insertPayload);

        if (notifyInsertErr && isMissingColumnError(notifyInsertErr) && 'ref_id' in insertPayload) {
          delete insertPayload.ref_id;
          const retryInsert = await supabase.from('notifications').insert(insertPayload);
          notifyInsertErr = retryInsert.error;
        }

        if (notifyInsertErr) {
          console.warn('Could not insert Pilikart delivery_alert notification:', notifyInsertErr);
        }
      }
    }
  } catch (notifyErr) {
    console.warn('Could not insert Pilikart delivery_alert notification:', notifyErr);
  }

  return { status: 'success', data: null };
}
