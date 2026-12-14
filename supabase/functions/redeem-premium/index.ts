// Grants Premium for a valid promo code. Codes live in the PREMIUM_PROMO_CODES secret
// (comma-separated). Store billing goes through RevenueCat (see sync-premium and
// revenuecat-webhook) — clients can never write profiles.is_premium.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, error, json } from '../_shared/http.ts';
import { rateLimit } from '../_shared/limits.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return error('METHOD_NOT_ALLOWED', 405);

  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return error('UNAUTHORIZED', 401);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return error('UNAUTHORIZED', 401);

  // Stops anyone from guessing promo codes.
  const limited = await rateLimit(req, 'redeem-premium', 10, 3600);
  if (limited) return limited;

  const { code } = await req.json().catch(() => ({ code: '' }));
  const valid = (Deno.env.get('PREMIUM_PROMO_CODES') ?? '')
    .split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  const normalized = String(code ?? '').trim().toUpperCase();
  if (!normalized || !valid.includes(normalized)) return error('INVALID_PROMO', 400);

  const { error: updateError } = await admin
    .from('profiles')
    .update({ is_premium: true, premium_source: `promo:${normalized}` })
    .eq('id', auth.user.id);
  if (updateError) return error('UNKNOWN', 500);
  return json({ ok: true });
});
