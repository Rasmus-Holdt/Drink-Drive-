import { useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { colors, fonts, radius, space } from '@/lib/theme';
import { T } from './ui';

export function Field({
  label,
  error,
  hint,
  style,
  ref,
  ...rest
}: TextInputProps & { label?: string; error?: string | null; hint?: string; ref?: Ref<ComponentRef<typeof TextInput>> }) {
    const [focused, setFocused] = useState(false);
    return (
      <View style={{ gap: 6 }}>
        {label ? <T variant="label">{label}</T> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.lime}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            styles.input,
            focused && { borderColor: colors.lime },
            error ? { borderColor: colors.danger } : null,
            style,
          ]}
        />
        {error ? (
          <T variant="small" color={colors.danger}>
            {error}
          </T>
        ) : hint ? (
          <T variant="small" color={colors.textFaint}>
            {hint}
          </T>
        ) : null}
      </View>
    );
}

const styles = StyleSheet.create({
  input: {
    outlineStyle: 'none' as never,
    height: 54,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: space.lg,
    fontFamily: fonts.bodySemi,
    fontSize: 16,
  },
});
