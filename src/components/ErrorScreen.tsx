import type { ErrorBoundaryProps } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { goHome } from '@/lib/nav';
import { colors, space } from '@/lib/theme';
import { Button, T } from './ui';

/**
 * Shown instead of a dead screen when something crashes while rendering. Rendered outside the app's
 * providers (it replaces the root layout), so it only uses plain building blocks.
 */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const [busy, setBusy] = useState(false);
  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <T variant="display">Something broke</T>
        <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
          The app hit a problem it didn’t expect. Your games and scores are saved. Try again, or head home.
        </T>
        {__DEV__ && (
          <T variant="small" color={colors.danger} style={{ marginTop: space.md }} numberOfLines={4}>
            {error.message}
          </T>
        )}
        <View style={{ marginTop: space.xl, gap: space.sm }}>
          <Button
            label="Try again"
            icon="refresh"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await retry();
              setBusy(false);
            }}
            testID="error-retry"
          />
          <Button
            label="Home"
            icon="home"
            variant="secondary"
            onPress={async () => {
              await retry();
              goHome();
            }}
          />
        </View>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: colors.bg },
});
