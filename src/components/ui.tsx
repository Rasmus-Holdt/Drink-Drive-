import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { colors, fonts, radius, space } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Stable Animated.Value (react-native-web lacks RN's useAnimatedValue). */
export function useAnimValue(initial: number) {
  const [value] = useState(() => new Animated.Value(initial));
  return value;
}

export function haptic(kind: 'light' | 'medium' | 'success' | 'warning' = 'light') {
  if (Platform.OS === 'web') return;
  if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  else if (kind === 'warning') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  else Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
}

// ── Typography ─────────────────────────────────────────────────
type Variant = 'hero' | 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'small' | 'label' | 'mono' | 'monoLg';

const variantStyles: Record<Variant, TextStyle> = {
  hero: { fontFamily: fonts.display, fontSize: 44, lineHeight: 46, letterSpacing: -1.5 },
  display: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.8 },
  title: { fontFamily: fonts.displaySemi, fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.bodyBold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 14, letterSpacing: 1.4, textTransform: 'uppercase' },
  mono: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 20 },
  monoLg: { fontFamily: fonts.mono, fontSize: 34, lineHeight: 38, letterSpacing: -1 },
};

export function T({
  variant = 'body',
  color,
  style,
  ...rest
}: TextProps & { variant?: Variant; color?: string }) {
  const defaultColor = variant === 'label' || variant === 'small' ? colors.textMuted : colors.text;
  return <Text {...rest} style={[variantStyles[variant], { color: color ?? defaultColor }, style]} />;
}

// ── Layout ─────────────────────────────────────────────────────
export function GlowBackdrop({ intensity = 1 }: { intensity?: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[`rgba(198,255,61,${0.13 * intensity})`, 'rgba(198,255,61,0.02)', 'transparent']}
        locations={[0, 0.35, 0.7]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.7, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function Card({
  children,
  style,
  glow,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  glow?: boolean;
  padded?: boolean;
}) {
  return (
    <View style={[styles.card, padded && { padding: space.lg }, glow && styles.cardGlow, style]}>{children}</View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.md }} />;
}

// ── Buttons ────────────────────────────────────────────────────
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  iconRight,
  loading,
  disabled,
  size = 'lg',
  style,
  testID,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  size?: 'lg' | 'md' | 'sm';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const scale = useAnimValue(1);
  const animate = (to: number) =>
    Animated.spring(scale, { toValue: to, useNativeDriver: Platform.OS !== 'web', speed: 40, bounciness: 6 }).start();

  const v = buttonVariants[variant];
  const h = size === 'lg' ? 58 : size === 'md' ? 48 : 38;
  const inactive = disabled || loading;

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!inactive, busy: !!loading }}
        disabled={inactive}
        onPressIn={() => animate(0.97)}
        onPressOut={() => animate(1)}
        onPress={() => {
          haptic(variant === 'primary' ? 'medium' : 'light');
          onPress?.();
        }}
        style={[
          styles.button,
          { height: h, backgroundColor: v.bg, borderColor: v.border, opacity: disabled ? 0.4 : 1 },
          size === 'sm' && { paddingHorizontal: space.md, borderRadius: radius.sm + 2 },
        ]}
      >
        {/* The label stays in the layout while loading, so the button keeps its width. */}
        <View style={[styles.buttonContent, loading && { opacity: 0 }]}>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 20} color={v.fg} />}
          <Text
            numberOfLines={1}
            style={{
              flexShrink: 1,
              color: v.fg,
              fontFamily: variant === 'primary' ? fonts.displaySemi : fonts.bodyBold,
              fontSize: size === 'lg' ? 16 : size === 'md' ? 15 : 13,
              letterSpacing: variant === 'primary' ? -0.2 : 0,
            }}
          >
            {label}
          </Text>
          {iconRight && <Ionicons name={iconRight} size={size === 'sm' ? 16 : 20} color={v.fg} />}
        </View>
        {loading && (
          <View style={styles.buttonSpinner} pointerEvents="none">
            <ActivityIndicator color={v.fg} />
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const buttonVariants: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.lime, fg: colors.onLime, border: colors.lime },
  secondary: { bg: colors.surface2, fg: colors.text, border: colors.borderStrong },
  ghost: { bg: 'transparent', fg: colors.text, border: 'transparent' },
  danger: { bg: colors.dangerTint, fg: colors.danger, border: 'rgba(255,90,96,0.35)' },
};

export function IconButton({
  icon,
  onPress,
  label,
  tone = 'default',
  size = 44,
  disabled,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  tone?: 'default' | 'lime' | 'danger';
  size?: number;
  disabled?: boolean;
}) {
  const fg = tone === 'lime' ? colors.onLime : tone === 'danger' ? colors.danger : colors.text;
  const bg = tone === 'lime' ? colors.lime : tone === 'danger' ? colors.dangerTint : colors.surface2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        haptic();
        onPress();
      }}
      style={({ pressed }) => [
        styles.iconButton,
        { width: size, height: size, backgroundColor: bg, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={size * 0.45} color={fg} />
    </Pressable>
  );
}

// ── Small pieces ───────────────────────────────────────────────
export function Pill({
  label,
  tone = 'default',
  icon,
  style,
}: {
  label: string;
  tone?: 'default' | 'lime' | 'amber' | 'danger' | 'solid';
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const map = {
    default: { bg: colors.surface3, fg: colors.textMuted },
    lime: { bg: colors.limeTint, fg: colors.lime },
    amber: { bg: colors.amberTint, fg: colors.amber },
    danger: { bg: colors.dangerTint, fg: colors.danger },
    solid: { bg: colors.lime, fg: colors.onLime },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: map.bg }, style]}>
      {icon && <Ionicons name={icon} size={12} color={map.fg} />}
      <Text style={{ color: map.fg, fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.6 }}>{label}</Text>
    </View>
  );
}

export function Avatar({
  name,
  color,
  uri,
  size = 40,
  ring,
}: {
  name: string;
  color: string;
  /** Profile picture. Falls back to coloured initials when missing or if it fails to load. */
  uri?: string | null;
  size?: number;
  ring?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  const showImage = Boolean(uri) && failed !== uri;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${name}'s profile picture`}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        borderWidth: ring ? 2 : showImage ? 1.5 : 0,
        borderColor: ring ? colors.bg : color,
      }}
    >
      {showImage ? (
        <Image
          source={{ uri: uri! }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
          onError={() => setFailed(uri ?? null)}
        />
      ) : (
        <Text style={{ fontFamily: fonts.display, fontSize: size * 0.36, color: '#0A0B0D' }}>{initials || '?'}</Text>
      )}
    </View>
  );
}

export function SectionLabel({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginBottom: space.sm, marginTop: space.xl }}>
      <T variant="label">{children}</T>
      {right}
    </Row>
  );
}

export function Banner({
  tone = 'default',
  icon,
  title,
  body,
  style,
}: {
  tone?: 'default' | 'amber' | 'danger' | 'lime';
  icon?: IconName;
  title: string;
  body?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const fg = tone === 'amber' ? colors.amber : tone === 'danger' ? colors.danger : tone === 'lime' ? colors.lime : colors.textMuted;
  const bg = tone === 'amber' ? colors.amberTint : tone === 'danger' ? colors.dangerTint : tone === 'lime' ? colors.limeTint : colors.surface;
  return (
    <View style={[styles.banner, { backgroundColor: bg }, style]}>
      {icon && <Ionicons name={icon} size={18} color={fg} style={{ marginTop: 1 }} />}
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyStrong" color={fg}>
          {title}
        </T>
        {body ? <T variant="small">{body}</T> : null}
      </View>
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl }}>
      <ActivityIndicator color={colors.lime} size="large" />
      {label ? <T variant="small">{label}</T> : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardGlow: {
    borderColor: 'rgba(198,255,61,0.35)',
    backgroundColor: '#11150B',
  },
  button: {
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, flexShrink: 1 },
  buttonSpinner: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  iconButton: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  banner: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
