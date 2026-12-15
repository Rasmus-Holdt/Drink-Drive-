// Per-user rate limiting backed by public.consume_rate_limit(). The RPC runs as the caller (their
// JWT is forwarded), so the counter is keyed on auth.uid() and can't be spent on someone else.
// Used by the functions that cost money (Google Places / Routes), so it fails closed.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { error } from './http.ts';

/**
 * Returns an error response unless the caller is a real signed-in user under the limit:
 * 401 without a user (the gateway also accepts the project's legacy anon JWT, which has none),
 * 429 over the limit, 503 when the user or the counter can't be checked. Otherwise null.
 */
export async function rateLimit(
  req: Request,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<Response | null> {
  const authorization = req.headers.get('Authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!authorization || !token) return error('UNAUTHORIZED', 401);
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });

  const { data: userData, error: userError } = await client.auth.getUser(token);
  if (userError && !(userError.status && userError.status < 500)) {
    console.error('user check failed', userError.message);
    return error('AUTH_UNAVAILABLE', 503);
  }
  if (!userData?.user) return error('UNAUTHORIZED', 401);

  const { data, error: rpcError } = await client.rpc('consume_rate_limit', {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (rpcError) {
    // Every call costs money, so a broken limiter must not wave requests through.
    console.error('rate limit check failed', rpcError.message);
    return error('RATE_LIMIT_UNAVAILABLE', 503);
  }
  return data === false ? error('RATE_LIMITED', 429) : null;
}
