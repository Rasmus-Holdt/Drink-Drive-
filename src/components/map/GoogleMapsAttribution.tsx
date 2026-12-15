import { StyleSheet, Text, type StyleProp, type ViewStyle, View } from 'react-native';

/**
 * Required wherever Google Places content (venue names, ratings, addresses, places found by search)
 * is shown without a Google map next to it. Google's rules: the exact text "Google Maps" —
 * never modified, translated or wrapped — 12–16sp, regular weight, white / #1F1F1F / #5E5E5E with
 * 4.5:1 contrast, Roboto or the system font. No Google "G" logo.
 * https://developers.google.com/maps/documentation/places/web-service/policies
 */
export function GoogleMapsAttribution({ style, align = 'flex-end' }: { style?: StyleProp<ViewStyle>; align?: 'flex-start' | 'flex-end' | 'center' }) {
  return (
    <View style={[{ alignSelf: align }, style]} accessibilityLabel="Place data from Google Maps" testID="google-maps-attribution">
      {/* No custom fontFamily: system font (Roboto on Android). */}
      <Text style={styles.text} numberOfLines={1} {...{ translate: 'no' }}>
        Google Maps
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  text: { color: '#FFFFFF', fontSize: 12, fontWeight: '400', letterSpacing: 0 },
});
