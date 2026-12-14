// Google Routes API proxy — walking paths through an ordered list of stops.
//   POST { points: [{lat,lng}, ...] }  (start first, then each venue in order, max 26)
//   → { legs: [{ polyline, source: 'google' }] }
// Only the path (coordinates) is requested: the app may keep coordinates for up to 30 days but no
// other Routes content, so it measures distance and walking time along the path itself.
import { corsHeaders, error, isFiniteCoord, json, serverKey } from '../_shared/http.ts';
import { rateLimit } from '../_shared/limits.ts';

type Pt = { lat: number; lng: number };
const wp = (p: Pt) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return error('METHOD_NOT_ALLOWED', 405);
  const key = serverKey();
  if (!key) return error('MAPS_UNAVAILABLE', 503, 'GOOGLE_MAPS_SERVER_KEY is not set');
  // Every call costs Google quota: cap each user at 40 calls per 10 minutes.
  const limited = await rateLimit(req, 'walking-route', 40, 600);
  if (limited) return limited;

  let points: Pt[];
  try {
    points = (await req.json()).points;
  } catch {
    return error('BAD_REQUEST');
  }
  if (!Array.isArray(points) || points.length < 2 || points.length > 26 ||
      !points.every((p) => isFiniteCoord(p?.lat, p?.lng))) {
    return error('BAD_REQUEST', 400, 'points');
  }

  const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'routes.legs.polyline.encodedPolyline',
    },
    body: JSON.stringify({
      origin: wp(points[0]),
      destination: wp(points[points.length - 1]),
      intermediates: points.slice(1, -1).map(wp),
      travelMode: 'WALK',
      polylineQuality: 'OVERVIEW',
    }),
  });
  if (!res.ok) {
    console.error('routes error', res.status, await res.text());
    return error('MAPS_UNAVAILABLE', 502);
  }
  const data = await res.json();
  const legs = (data.routes?.[0]?.legs ?? []).map((l: Record<string, any>) => ({
    polyline: l.polyline?.encodedPolyline ?? null,
    source: 'google',
  }));
  if (legs.length !== points.length - 1 || legs.some((l: { polyline: string | null }) => !l.polyline)) {
    return error('MAPS_UNAVAILABLE', 502, 'no walking route');
  }
  return json({ legs });
});
