// Called by the app right after a store purchase or "Restore purchases": re-reads the caller's
// entitlement from RevenueCat so Premium switches on without waiting for the webhook.
//   POST {} → { premium: boolean }
import { corsHeaders, error, json } from '../_shared/http.ts';
import { rateLimit } from '../_shared/limits.ts';
import { adminClient, syncPremium } from '../_shared/revenuecat.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return error('METHOD_NOT_ALLOWED', 405);

  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return error('UNAUTHORIZED', 401);
  const { data: auth, error: authError } = await adminClient().auth.getUser(token);
  if (authError || !auth.user) return error('UNAUTHORIZED', 401);

  const limited = await rateLimit(req, 'sync-premium', 20, 3600);
  if (limited) return limited;

  try {
    return json({ premium: await syncPremium(auth.user.id) });
  } catch (e) {
    const code = (e as Error).message === 'BILLING_UNAVAILABLE' ? 'BILLING_UNAVAILABLE' : 'UNKNOWN';
    return error(code, code === 'BILLING_UNAVAILABLE' ? 503 : 500);
  }
});
