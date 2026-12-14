// Google Places (New) proxy. The server key never leaves this function.
//   POST { action: 'nearby', lat, lng, radius, mix }        → { venues: VenueResult[] }   Nearby Search Pro
//   POST { action: 'text', query, lat?, lng? }              → { areas: StartArea[] }      Text Search Pro
//   POST { action: 'details', lobbyId, placeIds: string[] } → { info: Record<id, VenueInfo> }  Place Details Pro
// Nothing returned here is stored by the app except place IDs and (≤ 30 days) coordinates; see the
// 20261215020000_google_maps_content migration. 'details' is for the lobby host only, to keep the
// number of billed calls down (the other players don't see venue names).
// JWT verification is enforced by the Supabase gateway (verify_jwt = true).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, error, isFiniteCoord, json, serverKey } from '../_shared/http.ts';
import { rateLimit } from '../_shared/limits.ts';

const TYPES: Record<string, string[]> = {
  bars: ['bar', 'pub', 'wine_bar'],
  mixed: ['bar', 'pub', 'wine_bar', 'cafe', 'coffee_shop'],
  alcohol_free: ['cafe', 'coffee_shop', 'tea_house'],
};

// No rating / userRatingCount: those would bill every search at the Enterprise SKU.
const NEARBY_FIELDS = [
  'places.id', 'places.displayName', 'places.formattedAddress', 'places.location',
  'places.primaryType', 'places.googleMapsUri', 'places.businessStatus',
].join(',');
const DETAILS_FIELDS = 'id,displayName,formattedAddress,primaryType,googleMapsUri';
const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/;

interface GPlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  primaryType?: string;
  googleMapsUri?: string;
  businessStatus?: string;
}

async function places(path: string, key: string, fieldMask: string, body: unknown) {
  const res = await fetch(`https://places.googleapis.com/v1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fieldMask },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error('places error', res.status, await res.text());
    throw new Error('MAPS_UNAVAILABLE');
  }
  return (await res.json()) as { places?: GPlace[] };
}

function toVenue(p: GPlace) {
  return {
    placeId: p.id,
    name: p.displayName?.text ?? 'Unnamed venue',
    address: p.formattedAddress ?? '',
    lat: p.location!.latitude,
    lng: p.location!.longitude,
    primaryType: p.primaryType ?? null,
    mapsUri: p.googleMapsUri ?? null,
    source: 'google' as const,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return error('METHOD_NOT_ALLOWED', 405);
  const key = serverKey();
  if (!key) return error('MAPS_UNAVAILABLE', 503, 'GOOGLE_MAPS_SERVER_KEY is not set');
  // Every call costs Google quota: cap each user at 60 calls per 10 minutes.
  const limited = await rateLimit(req, 'places', 60, 600);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return error('BAD_REQUEST');
  }

  try {
    if (body.action === 'nearby') {
      const { lat, lng } = body;
      if (!isFiniteCoord(lat, lng)) return error('BAD_REQUEST', 400, 'lat/lng');
      const radius = Math.min(5000, Math.max(200, Number(body.radius) || 1500));
      const types = TYPES[String(body.mix)] ?? TYPES.mixed;

      // Two passes (popularity + distance) give a denser, better-spread candidate pool
      // than a single 20-result query.
      const searches = (['POPULARITY', 'DISTANCE'] as const).map((rankPreference) =>
        places('places:searchNearby', key, NEARBY_FIELDS, {
          includedTypes: types,
          maxResultCount: 20,
          rankPreference,
          locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius } },
        }),
      );
      const results = await Promise.all(searches);
      const seen = new Set<string>();
      const venues = results
        .flatMap((r) => r.places ?? [])
        .filter((p) => p.location && (!p.businessStatus || p.businessStatus === 'OPERATIONAL'))
        .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
        .map(toVenue);
      return json({ venues });
    }

    if (body.action === 'text') {
      const query = String(body.query ?? '').trim().slice(0, 120);
      if (query.length < 2) return error('BAD_REQUEST', 400, 'query');
      const bias = isFiniteCoord(body.lat, body.lng)
        ? { locationBias: { circle: { center: { latitude: body.lat, longitude: body.lng }, radius: 20000 } } }
        : {};
      const r = await places(
        'places:searchText',
        key,
        'places.id,places.displayName,places.formattedAddress,places.location',
        { textQuery: query, maxResultCount: 6, ...bias },
      );
      const areas = (r.places ?? [])
        .filter((p) => p.location)
        .map((p) => ({
          lat: p.location!.latitude,
          lng: p.location!.longitude,
          label: [p.displayName?.text, p.formattedAddress].filter(Boolean).join(' · '),
        }));
      return json({ areas });
    }

    if (body.action === 'details') {
      const lobbyId = String(body.lobbyId ?? '');
      const ids = Array.isArray(body.placeIds) ? [...new Set(body.placeIds.map(String))] : [];
      if (!lobbyId || !ids.length || ids.length > 40 || !ids.every((id) => PLACE_ID.test(id))) {
        return error('BAD_REQUEST', 400, 'placeIds');
      }
      // Runs as the caller: get_lobby_state checks membership; we then require the host and only
      // look up places that are actually on this lobby's course or candidate list.
      const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: req.headers.get('Authorization')! } },
        auth: { persistSession: false },
      });
      const [{ data: user }, { data: state, error: stateError }] = await Promise.all([
        caller.auth.getUser(),
        caller.rpc('get_lobby_state', { p_lobby: lobbyId }),
      ]);
      if (stateError || !state) return error('NOT_MEMBER', 403);
      if (state.lobby.hostId !== user.user?.id) return error('NOT_HOST', 403);
      const allowed = new Set<string>([
        ...state.holes.map((h: { venue: { placeId: string } }) => h.venue.placeId),
        ...state.lobby.candidates.map((c: { placeId: string }) => c.placeId),
      ]);
      const wanted = ids.filter((id) => allowed.has(id));
      const info: Record<string, unknown> = {};
      await Promise.all(
        wanted.map(async (id) => {
          const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
            headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': DETAILS_FIELDS },
          });
          if (!res.ok) {
            console.error('place details error', res.status, await res.text());
            return;
          }
          const p = (await res.json()) as GPlace;
          info[id] = {
            name: p.displayName?.text ?? 'Unnamed venue',
            address: p.formattedAddress ?? '',
            primaryType: p.primaryType ?? null,
            mapsUri: p.googleMapsUri ?? null,
          };
        }),
      );
      return json({ info });
    }

    return error('BAD_REQUEST', 400, 'unknown action');
  } catch (e) {
    return error(e instanceof Error ? e.message : 'MAPS_UNAVAILABLE', 502);
  }
});
