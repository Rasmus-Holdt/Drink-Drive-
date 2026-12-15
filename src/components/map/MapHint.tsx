import { StyleSheet, View } from 'react-native';

import { colors, radius } from '@/lib/theme';
import { T } from '../ui';

/** A short note over a map that has no route yet. At the top, clear of Google's logo and terms. */
export function MapHint({ label, top = 12 }: { label: string; top?: number }) {
  return (
    <View style={[styles.wrap, { top }]} pointerEvents="none">
      <View style={styles.pill}>
        <T variant="small" color={colors.text} style={{ textAlign: 'center' }}>
          {label}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(7,8,10,0.85)',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
