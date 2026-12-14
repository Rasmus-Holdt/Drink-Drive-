import { Linking } from 'react-native';

import type { LatLng, Venue } from './types';

/** Opens Google Maps with walking directions to a venue (app if installed, otherwise web). */
export function openWalkingDirections(to: Venue, from?: LatLng | null) {
  const params = new URLSearchParams({
    api: '1',
    destination: `${to.lat},${to.lng}`,
    travelmode: 'walking',
  });
  if (to.source === 'google') params.set('destination_place_id', to.placeId);
  if (from) params.set('origin', `${from.lat},${from.lng}`);
  return Linking.openURL(`https://www.google.com/maps/dir/?${params.toString()}`);
}

export function venueTypeLabel(type: string | null): string {
  if (!type) return 'Venue';
  return type
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
