// Per-user rate limiting backed by public.consume_rate_limit(). The RPC runs as the caller (their
// JWT is forwarded), so the counter is keyed on auth.uid() and can't be spent on someone else.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { error } from './http.ts';

/** Returns a 429 response when the caller is over the limit, otherwise null. Fails open on errors. */
export async function rateLimit(
  req: Request,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<Response | null> {
  const authorization = req.headers.get('Authorization');
  if (!authorization) return error('UNAUTHORIZED', 401);
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data, error: rpcError } = await client.rpc('consume_rate_limit', {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (rpcError) {
    // A broken limiter must not take the game down; log it and let the request through.
    console.error('rate limit check failed', rpcError.message);
    return null;
  }
  return data === false ? error('RATE_LIMITED', 429) : null;
}
