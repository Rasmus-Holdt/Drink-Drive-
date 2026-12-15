import { useState } from 'react';
import { View } from 'react-native';

import { useSession } from '@/lib/hooks/session';
import { colors, space } from '@/lib/theme';
import { Screen } from './Screen';
import { Button, T } from './ui';

/** Start-up without a connection. Your account is still on this phone; nothing is reset. */
export function Offline() {
  const { refresh } = useSession();
  const [busy, setBusy] = useState(false);
  return (
    <Screen back={false} title="No connection">
      <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
        We couldn’t reach Drink & Drive?. Your profile and games are safe. Check your signal and try again.
      </T>
      <View style={{ marginTop: space.xl }}>
        <Button
          label="Try again"
          icon="refresh"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            await refresh();
            setBusy(false);
          }}
          testID="offline-retry"
        />
      </View>
    </Screen>
  );
}
