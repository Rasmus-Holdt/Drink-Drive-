import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_DEFAULT, PROVIDER_GOOGLE } from 'react-native-maps';

import { config } from '@/lib/config';
import { decodePolyline } from '@/lib/game/route';
import { colors, fonts, radius } from '@/lib/theme';
import type { Hole, LatLng, StartArea } from '@/lib/types';
import { cameraFocus, coordsKey, isSinglePlace, parseCoordsKey } from './camera';
import { MapFallback } from './MapFallback';
import type { GameMapProps } from './types';

// Android always ships the Google Maps SDK; on iOS Google tiles need a configured key.
const provider = Platform.OS === 'android' || config.nativeGoogleMaps ? PROVIDER_GOOGLE : PROVIDER_DEFAULT;

const toCoord = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

export function GameMap({ start, holes, currentHole, height = 260, onSelectHole, emptyLabel }: GameMapProps) {
  const ref = useRef<MapView>(null);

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

  // Wait for the map before moving the camera: the first fit is the only one until the route or the
  // current hole changes, so it must not be lost by firing before the map exists.
  const [mapReady, setMapReady] = useState(false);
  const focusKey = coordsKey(cameraFocus(start, holes, currentHole));

  useEffect(() => {
    const focus = parseCoordsKey(focusKey);
    if (!mapReady || focus.length === 0) return;
    const t = setTimeout(() => {
      if (isSinglePlace(focus)) {
        // Fitting bounds around one point zooms in as far as the map goes.
        ref.current?.animateToRegion({ ...toCoord(focus[0]), latitudeDelta: 0.01, longitudeDelta: 0.01 });
      } else {
        ref.current?.fitToCoordinates(focus.map(toCoord), {
          edgePadding: { top: 60, right: 50, bottom: 60, left: 50 },
          animated: true,
        });
      }
    }, 250);
    return () => clearTimeout(t);
  }, [focusKey, mapReady]);

  if (points.length === 0) return <MapFallback start={start} holes={holes} height={height} emptyLabel={emptyLabel} />;

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        ref={ref}
        provider={provider}
        style={StyleSheet.absoluteFill}
        customMapStyle={provider === PROVIDER_GOOGLE ? DARK_STYLE : undefined}
        userInterfaceStyle="dark"
        showsUserLocation
        showsPointsOfInterests={false}
        showsCompass={false}
        toolbarEnabled={false}
        onMapReady={() => setMapReady(true)}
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
        {start && <StartMarker start={start} />}
        {holes.map((h) => {
          const look = currentHole === h.number ? 'active' : currentHole !== undefined && h.number < currentHole ? 'done' : 'next';
          // The look is part of the key, so a pin is re-snapshotted when the current hole moves on.
          return <HoleMarker key={`hole-${h.number}-${look}`} hole={h} look={look} onPress={() => onSelectHole?.(h.number)} />;
        })}
      </MapView>
    </View>
  );
}

/**
 * Google Maps draws a custom marker from a snapshot of its view. Keep tracking the view while it first
 * lays out (a snapshot taken too early is blank or clipped on Android), then stop, so the map isn't
 * redrawing the marker on every frame. A marker whose look changes must be remounted to update.
 */
function useSnapshotTracking() {
  const [tracking, setTracking] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTracking(false), 500);
    return () => clearTimeout(t);
  }, []);
  return tracking;
}

function StartMarker({ start }: { start: StartArea }) {
  const tracksViewChanges = useSnapshotTracking();
  return (
    <Marker coordinate={toCoord(start)} anchor={{ x: 0.5, y: 0.5 }} title="Start" description={start.label} tracksViewChanges={tracksViewChanges}>
      <View style={styles.start}>
        <Text style={styles.startText}>GO</Text>
      </View>
    </Marker>
  );
}

function HoleMarker({ hole, look, onPress }: { hole: Hole; look: 'active' | 'done' | 'next'; onPress: () => void }) {
  const tracksViewChanges = useSnapshotTracking();
  const active = look === 'active';
  return (
    <Marker
      coordinate={toCoord(hole.venue)}
      anchor={{ x: 0.5, y: 0.5 }}
      title={`Hole ${hole.number} · ${hole.venue.name}`}
      description={`Par ${hole.par}`}
      onPress={onPress}
      tracksViewChanges={tracksViewChanges}
    >
      <View style={[styles.pin, active && styles.pinActive, look === 'done' && styles.pinDone]}>
        <Text style={[styles.pinText, active && { color: colors.onLime }]}>{hole.number}</Text>
      </View>
    </Marker>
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
