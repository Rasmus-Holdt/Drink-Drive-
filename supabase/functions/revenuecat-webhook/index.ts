// RevenueCat → Supabase webhook. Configure it in the RevenueCat dashboard with this function's URL
// and an Authorization header value equal to the REVENUECAT_WEBHOOK_AUTH secret.
// Instead of trusting each event's details, every event triggers a fresh read of the subscriber
// from RevenueCat (renewals, cancellations, expirations, refunds and transfers all come out right).
// verify_jwt = false: RevenueCat can't send a Supabase JWT; the shared secret authenticates it.
import { error, json } from '../_shared/http.ts';
import { isSupabaseUserId, syncPremium } from '../_shared/revenuecat.ts';

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

interface RevenueCatEvent {
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return error('METHOD_NOT_ALLOWED', 405);
  const expected = Deno.env.get('REVENUECAT_WEBHOOK_AUTH');
  if (!expected) return error('BILLING_UNAVAILABLE', 503);
  if (!timingSafeEqual(req.headers.get('Authorization') ?? '', expected)) return error('UNAUTHORIZED', 401);

  let event: RevenueCatEvent;
  try {
    event = ((await req.json()) as { event?: RevenueCatEvent }).event ?? {};
  } catch {
    return error('BAD_REQUEST');
  }

  // Anonymous RevenueCat ids ($RCAnonymousID:…) aren't app users; only Supabase ids are synced.
  const ids = new Set(
    [
      event.app_user_id,
      event.original_app_user_id,
      ...(event.aliases ?? []),
      ...(event.transferred_from ?? []),
      ...(event.transferred_to ?? []),
    ].filter(isSupabaseUserId),
  );

  try {
    for (const id of ids) await syncPremium(id);
  } catch (e) {
    console.error('premium sync failed', event.type, (e as Error).message);
    // A non-2xx makes RevenueCat retry the event later.
    return error('UNKNOWN', 500);
  }
  return json({ ok: true, synced: ids.size });
});
