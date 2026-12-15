// Deletes the caller's account: profile pictures, the RevenueCat customer (best effort) and the
// auth user. Deleting the auth user cascades to profiles and the player's own lobby rows/scores;
// the handoff_lobbies_before_profile_delete trigger passes hosted lobbies on to another player so
// other people's games and history survive.
//   POST { confirm: 'DELETE' } → { deleted: true }
import { corsHeaders, error, json } from '../_shared/http.ts';
import { adminClient } from '../_shared/revenuecat.ts';

const AVATAR_BUCKET = 'avatars';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return error('METHOD_NOT_ALLOWED', 405);

  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return error('UNAUTHORIZED', 401);
  const admin = adminClient();
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return error('UNAUTHORIZED', 401);
  const userId = auth.user.id;

  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== 'DELETE') return error('CONFIRMATION_REQUIRED', 400);

  // 1. Profile pictures: everything in the user's own folder.
  const storage = admin.storage.from(AVATAR_BUCKET);
  for (;;) {
    const { data: files, error: listError } = await storage.list(userId, { limit: 100 });
    if (listError) return error('UNKNOWN', 500, 'avatar list failed');
    if (!files?.length) break;
    const { error: removeError } = await storage.remove(files.map((f) => `${userId}/${f.name}`));
    if (removeError) return error('UNKNOWN', 500, 'avatar delete failed');
  }

  // 2. RevenueCat customer record (purchase history keyed by our user id). Best effort: the store
  //    subscription itself can only be cancelled by the user in the App Store / Google Play.
  const rcSecret = Deno.env.get('REVENUECAT_SECRET_KEY');
  if (rcSecret) {
    await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${rcSecret}` },
    }).catch(() => undefined);
  }

  // 3. The auth user. Cascades: profiles → lobby_players, scores, lobby_bans, rate_limits.
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) return error('UNKNOWN', 500, 'user delete failed');

  return json({ deleted: true });
});
