import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Field } from '@/components/Field';
import { LegalLinks } from '@/components/Legal';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Avatar, Button, Row, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { config } from '@/lib/config';
import { useSession } from '@/lib/hooks/session';
import { lastLobby } from '@/lib/lastLobby';
import { avatarColors, colors, space } from '@/lib/theme';
import { goHome } from '@/lib/nav';

export default function Welcome() {
  const { next, code } = useLocalSearchParams<{ next?: string; code?: string }>();
  const { setProfile } = useSession();
  const toast = useToast();
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(avatarColors[0]);
  const [busy, setBusy] = useState(false);
  const trimmed = name.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= 24;

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      const profile = await backend.signIn(trimmed, color);
      setProfile(profile);
      if (next === 'create') {
        const id = await backend.createLobby();
        await lastLobby.set(id);
        router.replace(`/lobby/${id}`);
      } else if (next === 'join') router.replace({ pathname: '/join', params: code ? { code } : {} });
      else if (next === 'profile') router.replace('/profile');
      else goHome();
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      eyebrow="Before you tee off"
      title="What should we call you?"
      footer={<Button label="Let's go" iconRight="arrow-forward" onPress={submit} disabled={!valid} loading={busy} testID="welcome-submit" />}
    >
      <Row gap={space.lg} style={{ marginTop: space.lg, marginBottom: space.xl }}>
        <Avatar name={trimmed || '?'} color={color} size={64} />
        <View style={{ flex: 1 }}>
          <T variant="title">{trimmed || 'Your name'}</T>
          <T variant="small">This is how you&apos;ll appear on the leaderboard.</T>
        </View>
      </Row>
      <Field
        label="Display name"
        placeholder="e.g. Birdie Bella"
        value={name}
        onChangeText={setName}
        maxLength={24}
        autoFocus
        returnKeyType="go"
        onSubmitEditing={submit}
        testID="welcome-name"
      />
      <T variant="label" style={{ marginTop: space.xl, marginBottom: space.md }}>
        Colour
      </T>
      <Row gap={space.md} style={{ flexWrap: 'wrap' }}>
        {avatarColors.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="radio"
            accessibilityState={{ selected: c === color }}
            accessibilityLabel={`Colour ${c}`}
            onPress={() => setColor(c)}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: c,
              borderWidth: 3,
              borderColor: c === color ? colors.text : 'transparent',
            }}
          />
        ))}
      </Row>
      <T variant="small" color={colors.textFaint} style={{ marginTop: space.xl }}>
        {config.devMode
          ? 'Dev mode: your profile is stored on this device only.'
          : 'We create a guest account for you. Add an email later in your profile to keep your history across devices.'}
      </T>
      <Pressable
        onPress={() => router.push({ pathname: '/sign-in', params: { ...(next ? { next } : {}), ...(code ? { code } : {}) } })}
        accessibilityRole="button"
        hitSlop={8}
        style={{ marginTop: space.lg, alignSelf: 'flex-start' }}
        testID="welcome-sign-in"
      >
        <T variant="small" color={colors.lime}>
          Already have an account? Sign in with email
        </T>
      </Pressable>
      <T variant="small" color={colors.textFaint} style={{ marginTop: space.xl, marginBottom: space.xs }}>
        By continuing you accept the terms and confirm you are of legal drinking age.
      </T>
      <LegalLinks />
    </Screen>
  );
}
