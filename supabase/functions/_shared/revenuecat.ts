// RevenueCat is the source of truth for store subscriptions. Both the webhook and the in-app
// "sync after purchase" call ask RevenueCat for the subscriber and mirror the entitlement into
// profiles.is_premium with the service role. The app's RevenueCat App User ID is the Supabase
// user id, so the two always line up.
import { createClient } from 'npm:@supabase/supabase-js@2';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSupabaseUserId(id: unknown): id is string {
  return typeof id === 'string' && UUID.test(id);
}

export function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
}

interface Entitlement {
  expires_date: string | null;
}

/** Whether the user's Premium entitlement is active right now, according to RevenueCat. */
async function hasActiveEntitlement(userId: string): Promise<boolean> {
  const secret = Deno.env.get('REVENUECAT_SECRET_KEY');
  if (!secret) throw new Error('BILLING_UNAVAILABLE');
  const entitlement = Deno.env.get('REVENUECAT_ENTITLEMENT_ID') ?? 'premium';
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    console.error('revenuecat error', res.status, await res.text());
    throw new Error('BILLING_UNAVAILABLE');
  }
  const body = (await res.json()) as { subscriber?: { entitlements?: Record<string, Entitlement> } };
  const e = body.subscriber?.entitlements?.[entitlement];
  if (!e) return false;
  return e.expires_date === null || new Date(e.expires_date).getTime() > Date.now();
}

/**
 * Sets profiles.is_premium from RevenueCat. Only removes Premium that came from the store, so a
 * promo-code Premium is never taken away by a lapsed (or never-started) subscription.
 */
export async function syncPremium(userId: string): Promise<boolean> {
  const active = await hasActiveEntitlement(userId);
  const admin = adminClient();
  if (active) {
    const { error } = await admin
      .from('profiles')
      .update({ is_premium: true, premium_source: 'revenuecat' })
      .eq('id', userId);
    if (error) throw new Error('UNKNOWN');
  } else {
    const { error } = await admin
      .from('profiles')
      .update({ is_premium: false, premium_source: null })
      .eq('id', userId)
      .eq('premium_source', 'revenuecat');
    if (error) throw new Error('UNKNOWN');
  }
  return active;
}
