/// <reference types="google.maps" />
// Web map: Google Maps JavaScript API with the same dark style, pins and legs as the phone app.
// Google Places results may only be shown on a Google map, so there is no other tile provider:
// without EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY (or if Google rejects it) web shows the route schematic.
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { config } from '@/lib/config';
import { useKnownPosition } from '@/lib/location';
import { colors, fonts, radius } from '@/lib/theme';
import { cameraFocus, coordsKey, isSinglePlace, parseCoordsKey } from './camera';
import { DARK_MAP_STYLE } from './darkStyle';
import { htmlOverlay, loadGoogleMaps, onGoogleMapsAuthFailure, type GoogleMapsLibs } from './googleMapsWeb';
import { holeLook, LEG_CASING, LEG_STYLE, NEARBY_ZOOM, PIN_RING, routeLegs, WORLD_VIEW, type HoleLook, type MapLeg } from './legs';
import { useMapType, type MapType } from './mapType';
import { MAP_TOGGLE_SPACE, MapTypeToggle } from './MapTypeToggle';
import { MapFallback } from './MapFallback';
import { MapHint } from './MapHint';
import type { GameMapProps } from './types';

export function GameMap(props: GameMapProps) {
  const [failed, setFailed] = useState(false);
  if (!config.googleMapsWebKey || failed) return <MapFallback {...props} />;
  return <GoogleMap {...props} onFail={setFailed} />;
}

/** Everything drawn on the map, as plain data, so a refetch with the same route redraws nothing. */
interface Drawing {
  start: { lat: number; lng: number; label: string } | null;
  legs: MapLeg[];
  pins: { number: number; lat: number; lng: number; title: string; look: HoleLook }[];
  clickable: boolean;
}

const EDGE_PADDING = { top: 60, right: 50, bottom: 60, left: 50 };
const SINGLE_PLACE_ZOOM = 15;

function GoogleMap({
  start,
  holes,
  currentHole,
  height = 260,
  onSelectHole,
  emptyLabel,
  onFail,
}: GameMapProps & { onFail: (failed: boolean) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<{ map: google.maps.Map; libs: GoogleMapsLibs } | null>(null);
  const isEmpty = !start && holes.length === 0;
  const known = useKnownPosition(isEmpty);
  const [mapType, setMapType] = useMapType();
  // Read once when the map is created; later switches go through the effect below.
  const initialType = useRef(mapType);

  useEffect(() => {
    let alive = true;
    const unsubscribe = onGoogleMapsAuthFailure(() => onFail(true));
    loadGoogleMaps(config.googleMapsWebKey).then(
      (libs) => {
        if (!alive || !container.current) return;
        const m = new libs.Map(container.current, {
          center: WORLD_VIEW.center,
          zoom: WORLD_VIEW.zoom,
          ...typeOptions(initialType.current),
          backgroundColor: '#0f1114',
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          // The map sits in a scrolling page: one finger / the mouse wheel scrolls the page.
          gestureHandling: 'cooperative',
        });
        setMap({ map: m, libs });
      },
      () => alive && onFail(true),
    );
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [onFail]);

  // Same map, new tiles: the camera and zoom don't move. The dark style is for the street map only.
  useEffect(() => {
    map?.map.setOptions(typeOptions(mapType));
  }, [map, mapType]);

  // Latest tap handler without redrawing the pins whenever the parent re-renders.
  const selectRef = useRef(onSelectHole);
  useEffect(() => {
    selectRef.current = onSelectHole;
  });

  const drawKey = useMemo(() => {
    const drawing: Drawing = {
      start: start ? { lat: start.lat, lng: start.lng, label: start.label } : null,
      legs: routeLegs(start, holes, currentHole),
      pins: holes.map((h) => ({
        number: h.number,
        lat: h.venue.lat,
        lng: h.venue.lng,
        title: `Hole ${h.number} · ${h.venue.name} · par ${h.par}`,
        look: holeLook(h.number, currentHole),
      })),
      clickable: Boolean(onSelectHole),
    };
    return JSON.stringify(drawing);
  }, [start, holes, currentHole, onSelectHole]);

  useEffect(() => {
    if (!map) return;
    const d = JSON.parse(drawKey) as Drawing;
    const casings = d.legs.map(
      (leg) =>
        new map.libs.Polyline({
          map: map.map,
          path: leg.path,
          clickable: false,
          zIndex: 0,
          strokeColor: LEG_CASING.color,
          strokeOpacity: LEG_CASING.opacity,
          strokeWeight: LEG_STYLE[leg.look].width + LEG_CASING.extraWidth,
        }),
    );
    const lines = d.legs.map((leg) => {
      const s = LEG_STYLE[leg.look];
      return new map.libs.Polyline({
        map: map.map,
        path: leg.path,
        clickable: false,
        zIndex: leg.look === 'active' ? 2 : 1,
        strokeColor: s.color,
        strokeWeight: s.width,
        // Estimates (dev mode) are dashed, like on the phone.
        strokeOpacity: leg.estimate ? 0 : s.opacity,
        icons: leg.estimate
          ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: s.opacity, strokeColor: s.color, scale: s.width - 1 }, offset: '0', repeat: '12px' }]
          : undefined,
      });
    });
    const overlays = [
      ...(d.start ? [htmlOverlay(map.libs, d.start, startPin(d.start.label))] : []),
      ...d.pins.map((p) => htmlOverlay(map.libs, p, holePin(p, d.clickable ? () => selectRef.current?.(p.number) : null))),
    ];
    overlays.forEach((o) => o.setMap(map.map));
    return () => {
      casings.forEach((l) => l.setMap(null));
      lines.forEach((l) => l.setMap(null));
      overlays.forEach((o) => o.setMap(null));
    };
  }, [map, drawKey]);

  // Same camera rule as the phone: move only when the framed coordinates change, not on every refetch.
  const focusKey = coordsKey(cameraFocus(start, holes, currentHole));
  useEffect(() => {
    if (!map) return;
    const focus = parseCoordsKey(focusKey);
    if (focus.length === 0) return;
    if (isSinglePlace(focus)) {
      // Fitting bounds around one point zooms in as far as the map goes.
      map.map.panTo(focus[0]);
      map.map.setZoom(SINGLE_PLACE_ZOOM);
    } else {
      const bounds = new map.libs.LatLngBounds();
      focus.forEach((p) => bounds.extend(p));
      map.map.fitBounds(bounds, EDGE_PADDING);
    }
  }, [map, focusKey]);

  // Nothing to frame yet: show the user's surroundings if we already know where they are.
  useEffect(() => {
    if (!map || !known || !isEmpty) return;
    map.map.setCenter(known);
    map.map.setZoom(NEARBY_ZOOM);
  }, [map, known, isEmpty]);

  return (
    <View style={[styles.wrap, { height }]}>
      {/* zIndex 0 keeps Google's own layers inside this box, under the hint. */}
      <div ref={container} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />
      {holes.length === 0 && <MapHint label={emptyLabel ?? 'Your route appears here'} top={MAP_TOGGLE_SPACE} />}
      {map && <MapTypeToggle value={mapType} onChange={setMapType} />}
    </View>
  );
}

function typeOptions(type: MapType): google.maps.MapOptions {
  // 'hybrid' is satellite with street names. Custom styles would tint the labels, so only on the street map.
  return type === 'satellite' ? { mapTypeId: 'hybrid', styles: null } : { mapTypeId: 'roadmap', styles: DARK_MAP_STYLE };
}

const PIN_BASE: Partial<CSSStyleDeclaration> = {
  position: 'absolute',
  transform: 'translate(-50%, -50%)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  // A dark ring keeps pins readable on bright satellite imagery.
  boxShadow: `0 0 0 2px ${PIN_RING}, 0 2px 8px rgba(0, 0, 0, 0.55)`,
  userSelect: 'none',
};

function startPin(label: string): HTMLElement {
  const el = document.createElement('div');
  Object.assign(el.style, PIN_BASE, {
    padding: '4px 8px',
    borderRadius: '8px',
    background: colors.text,
    color: colors.bg,
    font: `10px "${fonts.display}", sans-serif`,
  });
  el.textContent = 'GO';
  el.title = `Start · ${label}`;
  return el;
}

function holePin(pin: Drawing['pins'][number], onPress: (() => void) | null): HTMLElement {
  const el = document.createElement('div');
  const active = pin.look === 'active';
  const size = active ? 36 : 30;
  Object.assign(el.style, PIN_BASE, {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    background: active ? colors.lime : colors.bg,
    border: `2px solid ${pin.look === 'done' ? colors.textFaint : colors.lime}`,
    color: active ? colors.onLime : colors.text,
    font: `13px "${fonts.mono}", monospace`,
    zIndex: active ? '2' : '1',
    cursor: onPress ? 'pointer' : 'default',
  });
  el.textContent = String(pin.number);
  el.title = pin.title;
  if (onPress) {
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', pin.title);
    el.tabIndex = 0;
    el.addEventListener('click', onPress);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') onPress();
    });
  }
  return el;
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#0f1114',
  },
});
