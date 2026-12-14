import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts, radius, space } from '@/lib/theme';
import { haptic, IconButton, Row, T, type IconName } from './ui';

export interface Option<V extends string | number> {
  value: V;
  label: string;
  detail?: string;
  locked?: boolean;
  icon?: IconName;
}

/** Large selectable cards — used for difficulty, walk radius, venue mix. */
export function OptionCards<V extends string | number>({
  options,
  value,
  onChange,
  onLocked,
  columns = 1,
}: {
  options: Option<V>[];
  value: V;
  onChange: (v: V) => void;
  onLocked?: () => void;
  columns?: 1 | 3;
}) {
  return (
    <View style={{ flexDirection: columns === 3 ? 'row' : 'column', gap: space.sm }}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={o.label}
            onPress={() => {
              haptic();
              if (o.locked) onLocked?.();
              else onChange(o.value);
            }}
            style={[styles.option, columns === 3 && { flex: 1, alignItems: 'flex-start' }, selected && styles.optionSelected]}
          >
            <Row style={{ justifyContent: 'space-between', alignSelf: 'stretch' }}>
              <Row gap={8}>
                {o.icon && <Ionicons name={o.icon} size={16} color={selected ? colors.lime : colors.textMuted} />}
                <T variant="bodyStrong" color={selected ? colors.text : colors.textMuted}>
                  {o.label}
                </T>
              </Row>
              {o.locked ? (
                <Ionicons name="lock-closed" size={14} color={colors.textFaint} />
              ) : selected ? (
                <Ionicons name="checkmark-circle" size={18} color={colors.lime} />
              ) : null}
            </Row>
            {o.detail ? (
              <T variant="small" color={colors.textFaint} style={{ marginTop: 2 }}>
                {o.detail}
              </T>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Compact pill segmented control. */
export function Chips<V extends string | number>({
  options,
  value,
  onChange,
}: {
  options: Option<V>[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => {
              haptic();
              onChange(o.value);
            }}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <T variant="bodyStrong" color={selected ? colors.onLime : colors.textMuted} style={{ fontSize: 14 }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </Row>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  softMax,
  onSoftMax,
  suffix,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  /** Above this, pressing + calls onSoftMax instead (e.g. Premium upsell). */
  softMax?: number;
  onSoftMax?: () => void;
  suffix?: string;
}) {
  const limit = softMax ?? max;
  return (
    <Row style={styles.stepper} gap={space.lg}>
      <IconButton icon="remove" label="Decrease" onPress={() => onChange(Math.max(min, value - 1))} size={48} />
      <View style={{ flex: 1, alignItems: 'center' }}>
        <T style={{ fontFamily: fonts.mono, fontSize: 40, lineHeight: 44, color: colors.text }}>{value}</T>
        {suffix ? <T variant="small">{suffix}</T> : null}
      </View>
      <IconButton
        icon="add"
        label="Increase"
        tone="lime"
        onPress={() => {
          if (value >= limit) {
            if (softMax !== undefined && value < max) onSoftMax?.();
            return;
          }
          onChange(value + 1);
        }}
        size={48}
      />
    </Row>
  );
}

export function ToggleRow({
  title,
  detail,
  value,
  onChange,
  locked,
  onLocked,
  icon,
}: {
  title: string;
  detail?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  locked?: boolean;
  onLocked?: () => void;
  icon?: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: locked }}
      accessibilityLabel={title}
      onPress={() => {
        haptic();
        if (locked) onLocked?.();
        else onChange(!value);
      }}
      style={styles.toggleRow}
    >
      {icon && (
        <View style={styles.toggleIcon}>
          <Ionicons name={icon} size={18} color={locked ? colors.textFaint : colors.lime} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Row gap={6}>
          <T variant="bodyStrong" color={locked ? colors.textMuted : colors.text}>
            {title}
          </T>
          {locked && <Ionicons name="lock-closed" size={12} color={colors.textFaint} />}
        </Row>
        {detail ? <T variant="small">{detail}</T> : null}
      </View>
      <View style={[styles.switch, value && !locked && styles.switchOn]}>
        <View style={[styles.knob, value && !locked && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  option: {
    padding: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionSelected: { borderColor: colors.lime, backgroundColor: '#12160B' },
  chip: {
    paddingHorizontal: space.lg,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.lime, borderColor: colors.lime },
  stepper: {
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  toggleIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switch: {
    width: 50,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface3,
    padding: 3,
    justifyContent: 'center',
  },
  switchOn: { backgroundColor: colors.lime },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.textMuted },
  knobOn: { backgroundColor: colors.onLime, transform: [{ translateX: 20 }] },
});
