import { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';

import { config } from '@/lib/config';
import { decodePolyline } from '@/lib/game/route';
import { colors, fonts, radius } from '@/lib/theme';
import { hasCoords } from '@/lib/venueStorage';
import type { LatLng } from '@/lib/types';
import { MapFallback } from './MapFallback';
import type { GameMapProps } from './types';

// Google Places / Routes content may only be drawn on a Google map — never on Apple Maps. So the
// map is always the Google provider, and without a Google Maps key for this platform we show the
// route schematic (with "Google Maps" attribution) instead of falling back to Apple Maps.
const hasGoogleMap = Platform.OS === 'ios' ? config.googleMapsIos : Platform.OS === 'android' ? config.googleMapsAndroid : false;

const toCoord = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

export function GameMap({ start, holes: allHoles, currentHole, height = 260, onSelectHole, emptyLabel }: GameMapProps) {
  const ref = useRef<MapView>(null);
  // Coordinates are deleted after 30 days (Google terms); such holes can't be drawn.
  const holes = useMemo(() => allHoles.filter((h) => hasCoords(h.venue)), [allHoles]);

  const points = useMemo(() => [...(start ? [start] : []), ...holes.map((h) => h.venue)], [start, holes]);

  const legs = useMemo(
    () =>
      holes.map((h, i) => {
        const prev: LatLng | null = i === 0 ? start : holes[i - 1].venue;
        const path = h.leg?.polyline ? decodePolyline(h.leg.polyline) : prev ? [prev, h.venue] : [h.venue];
        return { number: h.number, path: path.map(toCoord), estimate: !h.leg?.polyline };
      }),
    [start, holes],
  );

  useEffect(() => {
    if (points.length === 0) return;
    const t = setTimeout(() => {
      const focus =
        currentHole && holes.length
          ? [holes[Math.max(0, currentHole - 2)]?.venue ?? start, holes[currentHole - 1]?.venue].filter(Boolean)
          : points;
      ref.current?.fitToCoordinates((focus as LatLng[]).map(toCoord), {
        edgePadding: { top: 60, right: 50, bottom: 60, left: 50 },
        animated: true,
      });
    }, 250);
    return () => clearTimeout(t);
  }, [points, currentHole, holes, start]);

  if (!hasGoogleMap || points.length === 0) return <MapFallback start={start} holes={holes} height={height} emptyLabel={emptyLabel} />;

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        ref={ref}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        customMapStyle={DARK_STYLE}
        userInterfaceStyle="dark"
        showsUserLocation
        showsPointsOfInterests={false}
        showsCompass={false}
        toolbarEnabled={false}
        initialRegion={{
          latitude: points[0].lat,
          longitude: points[0].lng,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }}
      >
        {legs.map((leg) => {
          const active = currentHole === leg.number;
          const done = currentHole !== undefined && leg.number < currentHole;
          return (
            <Polyline
              key={`leg-${leg.number}`}
              coordinates={leg.path}
              strokeColor={active ? colors.lime : done ? 'rgba(255,255,255,0.25)' : 'rgba(198,255,61,0.45)'}
              strokeWidth={active ? 5 : 3}
              lineDashPattern={leg.estimate ? [6, 6] : undefined}
            />
          );
        })}
        {start && (
          <Marker coordinate={toCoord(start)} anchor={{ x: 0.5, y: 0.5 }} title="Start" description={start.label}>
            <View style={styles.start}>
              <Text style={styles.startText}>GO</Text>
            </View>
          </Marker>
        )}
        {holes.map((h) => {
          const active = currentHole === h.number;
          const done = currentHole !== undefined && h.number < currentHole;
          return (
            <Marker
              key={h.venue.placeId}
              coordinate={toCoord(h.venue)}
              anchor={{ x: 0.5, y: 0.5 }}
              title={`Hole ${h.number}`}
              description={`Par ${h.par}`}
              onPress={() => onSelectHole?.(h.number)}
              tracksViewChanges={false}
            >
              <View style={[styles.pin, active && styles.pinActive, done && styles.pinDone]}>
                <Text style={[styles.pinText, active && { color: colors.onLime }]}>{h.number}</Text>
              </View>
            </Marker>
          );
        })}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinActive: { backgroundColor: colors.lime, width: 36, height: 36, borderRadius: 18 },
  pinDone: { borderColor: colors.textFaint },
  pinText: { color: colors.text, fontFamily: fonts.mono, fontSize: 13 },
  start: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.text,
  },
  startText: { color: colors.bg, fontFamily: fonts.display, fontSize: 10 },
});

const DARK_STYLE = [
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
