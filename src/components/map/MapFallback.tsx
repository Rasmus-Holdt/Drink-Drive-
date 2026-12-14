import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, Pattern, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import { decodePolyline } from '@/lib/game/route';
import { colors, fonts, radius } from '@/lib/theme';
import type { LatLng } from '@/lib/types';
import { hasCoords } from '@/lib/venueStorage';
import { T } from '../ui';
import { GoogleMapsAttribution } from './GoogleMapsAttribution';
import type { GameMapProps } from './types';

/**
 * Schematic route view: the real coordinates and walking polylines projected onto a grid.
 * Used on web (react-native-maps is native-only) and when there is nothing to show yet.
 */
export function MapFallback({ start, holes: allHoles, currentHole, height = 260, onSelectHole, emptyLabel }: GameMapProps) {
  // Coordinates are deleted after 30 days (Google terms); such holes can't be drawn.
  const holes = useMemo(() => allHoles.filter((h) => hasCoords(h.venue)), [allHoles]);
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const legs = useMemo(
    () =>
      holes.map((h, i) => {
        const prev: LatLng | null = i === 0 ? start : holes[i - 1].venue;
        const path = h.leg?.polyline ? decodePolyline(h.leg.polyline) : prev ? [prev, h.venue] : [h.venue];
        return { number: h.number, path, estimate: !h.leg?.polyline };
      }),
    [start, holes],
  );

  const project = useMemo(() => {
    const all: LatLng[] = [...(start ? [start] : []), ...legs.flatMap((l) => l.path)];
    if (!all.length || !width) return null;
    const lats = all.map((p) => p.lat);
    const lngs = all.map((p) => p.lng);
    const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const k = Math.cos((midLat * Math.PI) / 180);
    const minX = Math.min(...lngs) * k;
    const maxX = Math.max(...lngs) * k;
    const minY = Math.min(...lats);
    const maxY = Math.max(...lats);
    const pad = 34;
    const spanX = Math.max(maxX - minX, 0.002);
    const spanY = Math.max(maxY - minY, 0.002);
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const offX = (width - spanX * scale) / 2;
    const offY = (height - spanY * scale) / 2;
    return (p: LatLng) => ({
      x: offX + (p.lng * k - minX) * scale,
      y: height - (offY + (p.lat - minY) * scale),
    });
  }, [start, legs, width, height]);

  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout}>
      {width > 0 && (
        <Svg width={width} height={height}>
          <Defs>
            <Pattern id="grid" width={24} height={24} patternUnits="userSpaceOnUse">
              <Line x1={0} y1={0} x2={24} y2={0} stroke="#1a1d22" strokeWidth={1} />
              <Line x1={0} y1={0} x2={0} y2={24} stroke="#1a1d22" strokeWidth={1} />
            </Pattern>
          </Defs>
          <Rect x={0} y={0} width={width} height={height} fill="url(#grid)" />
          {project &&
            legs.map((leg) => {
              const active = currentHole === leg.number;
              const done = currentHole !== undefined && leg.number < currentHole;
              return (
                <Polyline
                  key={`leg-${leg.number}`}
                  points={leg.path.map((p) => project(p)).map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={active ? colors.lime : done ? 'rgba(255,255,255,0.22)' : 'rgba(198,255,61,0.45)'}
                  strokeWidth={active ? 4 : 2.5}
                  strokeDasharray={leg.estimate ? '6 6' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          {project && start && (
            <G>
              <Rect x={project(start).x - 15} y={project(start).y - 10} width={30} height={20} rx={6} fill={colors.text} />
              <SvgText
                x={project(start).x}
                y={project(start).y + 4}
                fontSize={10}
                fontFamily={fonts.display}
                fontWeight="800"
                fill={colors.bg}
                textAnchor="middle"
              >
                GO
              </SvgText>
            </G>
          )}
          {project &&
            holes.map((h) => {
              const p = project(h.venue);
              const active = currentHole === h.number;
              const done = currentHole !== undefined && h.number < currentHole;
              const r = active ? 16 : 13;
              return (
                <G key={h.venue.placeId}>
                  {active && <Circle cx={p.x} cy={p.y} r={r + 8} fill={colors.lime} opacity={0.18} />}
                  <Circle
                    cx={p.x}
                    cy={p.y}
                    r={r}
                    fill={active ? colors.lime : colors.bg}
                    stroke={done ? colors.textFaint : colors.lime}
                    strokeWidth={2}
                  />
                  <SvgText
                    x={p.x}
                    y={p.y + 4.5}
                    fontSize={12}
                    fontFamily={fonts.mono}
                    fontWeight="700"
                    fill={active ? colors.onLime : colors.text}
                    textAnchor="middle"
                  >
                    {h.number}
                  </SvgText>
                </G>
              );
            })}
        </Svg>
      )}
      {onSelectHole && project && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {holes.map((h) => {
            const p = project(h.venue);
            return (
              <Pressable
                key={h.venue.placeId}
                accessibilityLabel={`Hole ${h.number}`}
                onPress={() => onSelectHole(h.number)}
                style={{ position: 'absolute', left: p.x - 20, top: p.y - 20, width: 40, height: 40 }}
              />
            );
          })}
        </View>
      )}
      {!holes.length && (
        <View style={styles.empty} pointerEvents="none">
          <T variant="small" style={{ textAlign: 'center' }}>
            {emptyLabel ?? 'Your route appears here'}
          </T>
        </View>
      )}
      <View style={styles.tag} pointerEvents="none">
        <T style={{ fontFamily: fonts.bodyBold, fontSize: 10, letterSpacing: 0.8 }} color={colors.textMuted}>
          ROUTE SCHEMATIC
        </T>
      </View>
      {holes.some((h) => h.venue.source === 'google') || holes.some((h) => h.leg?.source === 'google') ? (
        <View style={styles.attribution} pointerEvents="none">
          <GoogleMapsAttribution />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#0D0F12',
  },
  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 24 },
  attribution: { position: 'absolute', right: 10, bottom: 8, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(7,8,10,0.8)' },
  tag: {
    position: 'absolute',
    right: 10,
    top: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(7,8,10,0.8)',
  },
});
