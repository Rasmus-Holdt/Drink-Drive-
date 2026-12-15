import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { Button, haptic, T } from '@/components/ui';
import { backend, BackendError } from '@/lib/backend';
import { useSession } from '@/lib/hooks/session';
import { lastLobby } from '@/lib/lastLobby';
import { colors, fonts, radius, space } from '@/lib/theme';

const LENGTH = 6;
const VALID = /^[A-HJ-NP-Z2-9]$/;

export default function Join() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { profile } = useSession();
  const [code, setCode] = useState((params.code ?? '').toUpperCase().slice(0, LENGTH));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  // Opened from an invite link without a profile yet: pick a name first, then come back with the code.
  useEffect(() => {
    if (!profile) router.replace({ pathname: '/welcome', params: { next: 'join', ...(params.code ? { code: params.code } : {}) } });
  }, [profile, params.code]);

  const onChange = (raw: string) => {
    setError(null);
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const bad = cleaned.split('').find((c) => !VALID.test(c));
    if (bad) setError(`Codes never contain "${bad}" (0, O, 1 and I are left out because they're easy to mix up). Check the code with your host.`);
    setCode(cleaned.split('').filter((c) => VALID.test(c)).join('').slice(0, LENGTH));
  };

  const submit = async () => {
    if (code.length !== LENGTH) {
      setError('Lobby codes are 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const id = await backend.joinLobby(code);
      haptic('success');
      await lastLobby.set(id);
      router.replace(`/lobby/${id}`);
    } catch (e) {
      haptic('warning');
      setError(e instanceof BackendError ? e.message : 'Could not join. Try again.');
      setTimeout(() => input.current?.focus(), 50);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      eyebrow="Join a game"
      title="Enter the lobby code"
      footer={
        <Button label="Join lobby" iconRight="arrow-forward" onPress={submit} loading={busy} disabled={code.length !== LENGTH} testID="join-submit" />
      }
    >
      <T variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
        Ask your host for the 6-character code shown in their lobby.
      </T>
      <Pressable onPress={() => input.current?.focus()} style={styles.boxes} accessibilityLabel="Lobby code input">
        {Array.from({ length: LENGTH }).map((_, i) => {
          const ch = code[i];
          const focused = i === Math.min(code.length, LENGTH - 1);
          return (
            <View key={i} style={[styles.box, ch && styles.boxFilled, focused && !ch && styles.boxFocus, error && styles.boxError]}>
              <T style={styles.char}>{ch ?? ''}</T>
            </View>
          );
        })}
      </Pressable>
      <TextInput
        ref={input}
        value={code}
        onChangeText={onChange}
        autoFocus
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={LENGTH + 2}
        returnKeyType="go"
        onSubmitEditing={submit}
        style={styles.hidden}
        testID="join-code"
        accessibilityLabel="Lobby code"
      />
      {error ? (
        <T variant="bodyStrong" color={colors.danger} style={{ marginTop: space.md }} accessibilityLiveRegion="assertive">
          {error}
        </T>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: 'row', gap: space.sm, marginTop: space.xl },
  box: {
    flex: 1,
    aspectRatio: 0.82,
    maxWidth: 64,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: { borderColor: colors.borderStrong, backgroundColor: colors.surface2 },
  boxFocus: { borderColor: colors.lime },
  boxError: { borderColor: colors.danger },
  char: { fontFamily: fonts.mono, fontSize: 28, color: colors.text },
  hidden: { position: 'absolute', opacity: 0, height: 1, width: 1 },
});
