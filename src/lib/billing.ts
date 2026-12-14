/**
 * Store billing on web: there is no App Store / Google Play here, so purchases are unavailable.
 * The native implementation lives in billing.native.ts (RevenueCat).
 */
import { BackendError } from './backend/types';
import type { PremiumOffer } from './billingOffer';

export const billing = {
  available: false,
  async getOffer(_userId: string | null): Promise<PremiumOffer> {
    throw new BackendError('BILLING_UNAVAILABLE', 'Premium is bought in the iOS or Android app.');
  },
  async purchase(_userId: string): Promise<void> {
    throw new BackendError('BILLING_UNAVAILABLE', 'Premium is bought in the iOS or Android app.');
  },
  async restore(_userId: string): Promise<void> {
    throw new BackendError('BILLING_UNAVAILABLE', 'Restore purchases in the iOS or Android app.');
  },
};
