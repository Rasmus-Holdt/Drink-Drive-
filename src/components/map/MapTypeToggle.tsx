import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, radius } from '@/lib/theme';
import { haptic, T } from '../ui';
import type { MapType } from './mapType';

const OPTIONS: [MapType, string][] = [
  ['satellite', 'Satellite'],
  ['map', 'Map'],
];

/** Top-right switch between satellite and the street map. Only on real Google maps, never the schematic. */
export function MapTypeToggle({ value, onChange }: { value: MapType; onChange: (type: MapType) => void }) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup">
      {OPTIONS.map(([type, label]) => {
        const selected = value === type;
        return (
          <Pressable
            key={type}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${label} view`}
            onPress={() => {
              if (selected) return;
              haptic();
              onChange(type);
            }}
            style={[styles.option, selected && styles.selected]}
            testID={`map-type-${type}`}
          >
            <T style={[styles.label, selected && { color: colors.onLime }]}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Room the toggle takes at the top of the map, so hints sit below it. */
export const MAP_TOGGLE_SPACE = 52;

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    padding: 3,
    gap: 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(7,8,10,0.85)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  option: { paddingHorizontal: 10, height: 28, borderRadius: radius.pill, justifyContent: 'center' },
  selected: { backgroundColor: colors.lime },
  label: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.textMuted },
});
