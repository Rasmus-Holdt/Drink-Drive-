/**
 * Google Maps styling (legacy JSON styles) shared by the native Google map and the web map. Points of
 * interest are hidden so the only places on the map are the course's own venues.
 */
export const DARK_MAP_STYLE: { featureType?: string; elementType?: string; stylers: Record<string, string>[] }[] = [
  { elementType: 'geometry', stylers: [{ color: '#0f1114' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#7d848d' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0f1114' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'simplified' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1c2026' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#242932' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#2c323b' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#06080a' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry', stylers: [{ color: '#14171b' }] },
];
