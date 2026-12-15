import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode, Ref } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { config } from '@/lib/config';
import { colors, fonts, space } from '@/lib/theme';
import { GlowBackdrop, haptic, Row, T } from './ui';

export function Screen({
  children,
  title,
  eyebrow,
  back = true,
  onBack,
  right,
  footer,
  scroll = true,
  glow = 1,
  contentStyle,
  scrollRef,
}: {
  children: ReactNode;
  title?: string;
  eyebrow?: string;
  back?: boolean;
  onBack?: () => void;
  right?: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  glow?: number;
  contentStyle?: ViewStyle;
  /** The scroll view, for screens that scroll to something themselves. */
  scrollRef?: Ref<ScrollViewInstance>;
}) {
  const insets = useSafeAreaInsets();
  const header = (title || back || right) && (
    <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
      <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={10}
            onPress={() => {
              haptic();
              if (onBack) onBack();
              else if (router.canGoBack()) router.back();
              else router.replace('/');
            }}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
        ) : (
          <View style={{ width: 44 }} />
        )}
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          {config.devMode && <DevModeTag />}
          {right}
        </View>
      </Row>
      {title ? (
        <View style={{ marginTop: space.md, gap: 4 }}>
          {eyebrow ? (
            <T variant="label" color={colors.lime}>
              {eyebrow}
            </T>
          ) : null}
          <T variant="display">{title}</T>
        </View>
      ) : null}
    </View>
  );

  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={[styles.content, { paddingBottom: footer ? space.xl : insets.bottom + space.xxl }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
  );

  return (
    <View style={styles.root}>
      {glow > 0 && <GlowBackdrop intensity={glow} />}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {header}
        {body}
        {footer ? (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>{footer}</View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

export function DevModeTag() {
  return (
    <View style={styles.devTag} accessibilityLabel="Development mode: local sample data">
      <View style={styles.devDot} />
      <T style={{ fontFamily: fonts.bodyBold, fontSize: 10, letterSpacing: 1 }} color={colors.amber}>
        DEV MODE
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: space.xl, paddingBottom: space.sm },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { paddingHorizontal: space.xl, paddingTop: space.md },
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: 'rgba(7,8,10,0.96)',
    gap: space.sm,
  },
  devTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.amberTint,
    borderWidth: 1,
    borderColor: 'rgba(255,181,71,0.3)',
  },
  devDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.amber },
});
