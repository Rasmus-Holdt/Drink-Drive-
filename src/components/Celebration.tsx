import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, space } from '@/lib/theme';
import type { Player } from '@/lib/types';
import { Avatar, haptic, T, useAnimValue } from './ui';

export interface CelebrationEvent {
  key: string;
  player: Player;
  /** Net result relative to par for the hole (negative = under par). */
  toPar: number;
  hole: number;
  isMe: boolean;
}

/**
 * Celebrates birdies and better. Driven by the NET result, so challenge bonuses and mulligans
 * count too; nothing here celebrates drinking fast for its own sake.
 */
export function celebrationFor(toPar: number): { title: string; line: (name: string, me: boolean) => string } | null {
  if (toPar <= -3)
    return { title: 'ALBATROSS!', line: (n, me) => (me ? 'You just broke the course.' : `${n} just broke the course.`) };
  if (toPar === -2)
    return { title: 'EAGLE!', line: (n, me) => (me ? 'Different level. Screenshot it.' : `${n} is on a different level.`) };
  if (toPar === -1) return { title: 'BIRDIE!', line: (n, me) => (me ? "You're cooking." : `${n} is cooking.`) };
  return null;
}

const CONFETTI_COLORS = [colors.lime, '#FFFFFF', colors.gold, colors.lime, '#FF8A1F'];
const USE_NATIVE = Platform.OS !== 'web';

export function Celebration({ event, onDone }: { event: CelebrationEvent; onDone: () => void }) {
  const t = useAnimValue(0);
  const fall = useAnimValue(0);
  const info = celebrationFor(event.toPar)!;
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  const pieces = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        left: `${(i * 37 + 11) % 100}%` as const,
        drift: ((i * 53) % 120) - 60,
        spin: `${((i * 97) % 720) - 360}deg`,
        delay: (i % 7) * 40,
        size: 6 + ((i * 7) % 8),
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        round: i % 3 === 0,
      })),
    [],
  );

  useEffect(() => {
    haptic('success');
    const anim = Animated.parallel([
      Animated.sequence([
        Animated.spring(t, { toValue: 1, friction: 5, tension: 90, useNativeDriver: USE_NATIVE }),
        Animated.delay(1500),
        Animated.timing(t, { toValue: 2, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: USE_NATIVE }),
      ]),
      Animated.timing(fall, { toValue: 1, duration: 2100, easing: Easing.out(Easing.quad), useNativeDriver: USE_NATIVE }),
    ]);
    anim.start(({ finished }) => finished && doneRef.current());
    return () => anim.stop();
  }, [t, fall]);

  const scale = t.interpolate({ inputRange: [0, 1, 2], outputRange: [0.4, 1, 1.15] });
  const opacity = t.interpolate({ inputRange: [0, 0.3, 1, 2], outputRange: [0, 1, 1, 0] });

  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      onPress={onDone}
      accessibilityRole="alert"
      accessibilityLabel={`${info.title} ${info.line(event.player.displayName, event.isMe)} Hole ${event.hole}.`}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity }]} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {pieces.map((p, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              top: -20,
              left: p.left,
              width: p.size,
              height: p.round ? p.size : p.size * 1.8,
              borderRadius: p.round ? p.size / 2 : 2,
              backgroundColor: p.color,
              opacity,
              transform: [
                { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [0, 620 + p.delay] }) },
                { translateX: fall.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
                { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', p.spin] }) },
              ],
            }}
          />
        ))}
      </View>
      <View pointerEvents="none" style={styles.center}>
        <Animated.View style={{ alignItems: 'center', opacity, transform: [{ scale }] }}>
          <Avatar name={event.player.displayName} color={event.player.avatarColor} uri={event.player.avatarUrl} size={76} />
          <View style={{ transform: [{ skewX: '-10deg' }, { rotate: '-4deg' }], marginTop: space.lg }}>
            <T style={styles.title}>{info.title}</T>
          </View>
          <T variant="heading" style={{ marginTop: space.sm, textAlign: 'center' }}>
            {info.line(event.player.displayName, event.isMe)}
          </T>
          <T variant="label" color={colors.lime} style={{ marginTop: 6 }}>
            Hole {event.hole}
          </T>
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(7,8,10,0.82)' },
  center: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  title: {
    fontFamily: fonts.display,
    fontSize: 54,
    lineHeight: 60,
    letterSpacing: -2,
    color: colors.lime,
    textShadowColor: 'rgba(198,255,61,0.55)',
    textShadowRadius: 24,
    textShadowOffset: { width: 0, height: 0 },
  },
});
