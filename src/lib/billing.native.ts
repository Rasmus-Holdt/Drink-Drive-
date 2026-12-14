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
import Purchases from 'react-native-purchases';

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

export const billing = {
  available: Boolean(apiKey),

  async purchase(userId: string): Promise<void> {
    try {
      await ensureConfigured(userId);
      const offerings = await Purchases.getOfferings();
      const pkg = offerings.current?.availablePackages[0];
      if (!pkg) throw new BackendError('BILLING_UNAVAILABLE', 'No Premium product is set up in the store yet.');
      await Purchases.purchasePackage(pkg);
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
