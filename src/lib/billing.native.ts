/**
 * Store billing through RevenueCat (StoreKit on iOS, Play Billing on Android).
 *
 * The RevenueCat App User ID is the Supabase user id, so the server can look the subscriber up
 * and set profiles.is_premium (sync-premium function + revenuecat-webhook). The app itself never
 * writes Premium; it only starts the purchase and then asks the server to re-check.
 *
 * Needs a development or store build: react-native-purchases is a native module.
 */
import { Platform } from 'react-native';
import Purchases, { type PurchasesPackage } from 'react-native-purchases';

import { BackendError } from './backend/types';
import { config } from './config';

const apiKey = Platform.OS === 'ios' ? config.revenueCatIosKey : Platform.OS === 'android' ? config.revenueCatAndroidKey : '';
let configuredFor: string | null = null;

async function ensureConfigured(userId: string) {
  if (!apiKey) throw new BackendError('BILLING_UNAVAILABLE');
  if (configuredFor === null) {
    Purchases.configure({ apiKey, appUserID: userId });
    configuredFor = userId;
  } else if (configuredFor !== userId) {
    await Purchases.logIn(userId);
    configuredFor = userId;
  }
}

function toError(e: unknown): BackendError {
  if (e instanceof BackendError) return e;
  if ((e as { userCancelled?: boolean | null })?.userCancelled) return new BackendError('PURCHASE_CANCELLED');
  return new BackendError('UNKNOWN', (e as Error)?.message || undefined);
}

/**
 * The Premium package to sell: the current offering's monthly package, else its annual one. Picked
 * by type (never just the first package in the list), so adding a package in RevenueCat can't change
 * what the button buys without a code change.
 */
async function premiumPackage(): Promise<PurchasesPackage> {
  const current = (await Purchases.getOfferings()).current;
  const pkg = current?.monthly ?? current?.annual ?? null;
  if (!pkg) throw new BackendError('BILLING_UNAVAILABLE', 'No Premium product is set up in the store yet.');
  return pkg;
}

const PERIODS: Record<string, string> = { D: 'day', W: 'week', M: 'month', Y: 'year' };

/** "P1M" → "month", "P3M" → "3 months" (ISO 8601 period from the store). */
function periodLabel(iso: string | null): string | null {
  const m = iso?.match(/^P(\d+)([DWMY])$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = PERIODS[m[2]];
  return n === 1 ? unit : `${n} ${unit}s`;
}

export interface PremiumOffer {
  /** Localised by the store, e.g. "29,00 kr." */
  price: string;
  /** "month", "year" … or null for a one-off purchase. */
  period: string | null;
}

export const billing = {
  available: Boolean(apiKey),

  /** Price and period of what "Upgrade" buys, straight from the store. */
  async offer(userId: string): Promise<PremiumOffer> {
    try {
      await ensureConfigured(userId);
      const { product } = await premiumPackage();
      return { price: product.priceString, period: periodLabel(product.subscriptionPeriod) };
    } catch (e) {
      throw toError(e);
    }
  },

  async purchase(userId: string): Promise<void> {
    try {
      await ensureConfigured(userId);
      await Purchases.purchasePackage(await premiumPackage());
    } catch (e) {
      throw toError(e);
    }
  },

  async restore(userId: string): Promise<void> {
    try {
      await ensureConfigured(userId);
      await Purchases.restorePurchases();
    } catch (e) {
      throw toError(e);
    }
  },
};
