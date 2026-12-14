import { Image } from 'expo-image';
import { View } from 'react-native';

import { colors, fonts } from '@/lib/theme';
import { T } from './ui';

const MARK = require('../../assets/images/logo-mark.png');

/**
 * Brand mark: a pint with a golf ball teed up on the foam and a driver crossed behind it.
 * Generated from assets/brand/build_logo.py, the same source as the app icon.
 */
export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <Image
      source={MARK}
      style={{ width: size, height: size }}
      contentFit="contain"
      accessibilityLabel="Drink & Drive? logo"
      accessible
    />
  );
}

/** Wordmark, slanted forward for a bit of speed. */
export function Logo({ size = 'lg', align = 'left' }: { size?: 'lg' | 'sm'; align?: 'left' | 'center' }) {
  const big = size === 'lg';
  const fs = big ? 50 : 22;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: big ? 12 : 8, alignSelf: align === 'center' ? 'center' : 'flex-start' }}>
      {!big && <BrandMark size={34} />}
      <View style={{ transform: [{ skewX: '-8deg' }] }}>
        <T
          style={{
            fontFamily: fonts.display,
            fontSize: fs,
            lineHeight: fs * 1.02,
            letterSpacing: big ? -2 : -0.6,
            textAlign: align === 'center' ? 'center' : 'left',
          }}
        >
          DRINK &amp;
          {!big ? ' ' : '\n'}
          DRIVE<T style={{ fontFamily: fonts.display, fontSize: fs, color: colors.lime }}>?</T>
        </T>
      </View>
    </View>
  );
}
