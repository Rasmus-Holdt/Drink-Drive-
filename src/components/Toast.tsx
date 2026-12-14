import Ionicons from '@expo/vector-icons/Ionicons';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, space } from '@/lib/theme';
import { T, useAnimValue, type IconName } from './ui';

type Tone = 'default' | 'success' | 'error';
interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
  icon?: IconName;
}

const ToastContext = createContext<(message: string, opts?: { tone?: Tone; icon?: IconName }) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const insets = useSafeAreaInsets();

  const show = useCallback((message: string, opts?: { tone?: Tone; icon?: IconName }) => {
    const id = ++nextId.current;
    setItems((list) => [...list.slice(-2), { id, message, tone: opts?.tone ?? 'default', icon: opts?.icon }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), 3200);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <View pointerEvents="none" style={[styles.host, { top: insets.top + 8 }]}>
        {items.map((t) => (
          <ToastView key={t.id} item={t} />
        ))}
      </View>
    </ToastContext.Provider>
  );
}

function ToastView({ item }: { item: ToastItem }) {
  const anim = useAnimValue(0);
  useEffect(() => {
    Animated.spring(anim, { toValue: 1, useNativeDriver: Platform.OS !== 'web', speed: 18, bounciness: 8 }).start();
  }, [anim]);
  const color = item.tone === 'success' ? colors.lime : item.tone === 'error' ? colors.danger : colors.text;
  const icon: IconName = item.icon ?? (item.tone === 'success' ? 'checkmark-circle' : item.tone === 'error' ? 'alert-circle' : 'information-circle');
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
        },
      ]}
    >
      <Ionicons name={icon} size={18} color={color} />
      <T variant="bodyStrong" style={{ flexShrink: 1 }}>
        {item.message}
      </T>
    </Animated.View>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center', gap: space.sm, zIndex: 100 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 12,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    maxWidth: 440,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
});
