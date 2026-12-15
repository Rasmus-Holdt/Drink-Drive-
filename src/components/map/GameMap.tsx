import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';

import { config } from '@/lib/config';
import { useKnownPosition } from '@/lib/location';
import { colors, fonts, radius } from '@/lib/theme';
import type { Hole, LatLng, StartArea } from '@/lib/types';
import { cameraFocus, coordsKey, isSinglePlace, parseCoordsKey } from './camera';
import { DARK_MAP_STYLE } from './darkStyle';
import { MapFallback } from './MapFallback';
import { MapHint } from './MapHint';
import { holeLook, LEG_CASING, LEG_STYLE, PIN_RING, routeLegs, WORLD_VIEW, type HoleLook } from './legs';
import { useMapType } from './mapType';
import { MAP_TOGGLE_SPACE, MapTypeToggle } from './MapTypeToggle';
import type { GameMapProps } from './types';

// Google Places / Routes content may only be drawn on a Google map, never on Apple Maps. So the map is
// always the Google provider, and without a Google Maps key for this platform (which would also crash
// the Android SDK) we show the route schematic, with "Google Maps" attribution, instead.
const hasGoogleMap = Platform.OS === 'ios' ? config.googleMapsIos : config.googleMapsAndroid;

export function GameMap(props: GameMapProps) {
  if (!hasGoogleMap) return <MapFallback {...props} />;
  return <NativeGoogleMap {...props} />;
}

const toCoord = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

function NativeGoogleMap({ start, holes, currentHole, height = 260, onSelectHole, emptyLabel }: GameMapProps) {
  const ref = useRef<MapView>(null);
  // Switching type only changes the tiles: the camera and zoom stay where they are.
  const [mapType, setMapType] = useMapType();
  const satellite = mapType === 'satellite';

  const points = useMemo(() => [...(start ? [start] : []), ...holes.map((h) => h.venue)], [start, holes]);
  const legs = useMemo(() => routeLegs(start, holes, currentHole), [start, holes, currentHole]);
  // Nothing to frame yet (route screen before a start is chosen): show where the user already is.
  const known = useKnownPosition(points.length === 0);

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

  useEffect(() => {
    if (!mapReady || !known || points.length > 0) return;
    ref.current?.animateToRegion({ ...toCoord(known), latitudeDelta: 0.05, longitudeDelta: 0.05 });
  }, [mapReady, known, points.length]);

  const initial = points[0] ?? null;

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        ref={ref}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        mapType={satellite ? 'hybrid' : 'standard'}
        customMapStyle={satellite ? [] : DARK_MAP_STYLE}
        userInterfaceStyle="dark"
        showsUserLocation
        showsPointsOfInterests={false}
        showsCompass={false}
        toolbarEnabled={false}
        onMapReady={() => setMapReady(true)}
        initialRegion={
          initial
            ? { ...toCoord(initial), latitudeDelta: 0.02, longitudeDelta: 0.02 }
            : { ...toCoord(WORLD_VIEW.center), latitudeDelta: 100, longitudeDelta: 100 }
        }
      >
        {legs.map((leg) => (
          <Polyline
            key={`casing-${leg.number}`}
            coordinates={leg.path.map(toCoord)}
            strokeColor={`rgba(7,8,10,${LEG_CASING.opacity})`}
            strokeWidth={LEG_STYLE[leg.look].width + LEG_CASING.extraWidth}
            zIndex={0}
          />
        ))}
        {legs.map((leg) => (
          <Polyline
            key={`leg-${leg.number}`}
            zIndex={1}
            coordinates={leg.path.map(toCoord)}
            strokeColor={legColor(leg.look)}
            strokeWidth={LEG_STYLE[leg.look].width}
            lineDashPattern={leg.estimate ? [6, 6] : undefined}
          />
        ))}
        {start && <StartMarker start={start} />}
        {holes.map((h) => {
          const look = holeLook(h.number, currentHole);
          // The look is part of the key, so a pin is re-snapshotted when the current hole moves on.
          return <HoleMarker key={`hole-${h.number}-${look}`} hole={h} look={look} onPress={() => onSelectHole?.(h.number)} />;
        })}
      </MapView>
      {holes.length === 0 && <MapHint label={emptyLabel ?? 'Your route appears here'} top={MAP_TOGGLE_SPACE} />}
      <MapTypeToggle value={mapType} onChange={setMapType} />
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
      <View style={styles.ring}>
        <View style={styles.start}>
          <Text style={styles.startText}>GO</Text>
        </View>
      </View>
    </Marker>
  );
}

function legColor(look: HoleLook) {
  const { color, opacity } = LEG_STYLE[look];
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${opacity})`;
}

function HoleMarker({ hole, look, onPress }: { hole: Hole; look: HoleLook; onPress: () => void }) {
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
      <View style={[styles.ring, { borderRadius: 999 }]}>
        <View style={[styles.pin, active && styles.pinActive, look === 'done' && styles.pinDone]}>
          <Text style={[styles.pinText, active && { color: colors.onLime }]}>{hole.number}</Text>
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  ring: { padding: 2, borderRadius: 10, backgroundColor: PIN_RING },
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
