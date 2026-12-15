import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { EmailCodeForm } from '@/components/EmailCodeForm';
import { Field } from '@/components/Field';
import { LegalLinks } from '@/components/Legal';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Avatar, Banner, Button, Card, Pill, Row, SectionLabel, T } from '@/components/ui';
import { pickAvatar } from '@/lib/avatarPicker';
import { backend } from '@/lib/backend';
import { config } from '@/lib/config';
import { confirm } from '@/lib/confirm';
import { DIFFICULTY_INFO } from '@/lib/game/rules';
import { formatToPar } from '@/lib/game/scoring';
import { useSession } from '@/lib/hooks/session';
import { lastLobby } from '@/lib/lastLobby';
import { avatarColors, colors, fonts, radius, space } from '@/lib/theme';
import type { HistoryItem } from '@/lib/types';
import { goHome } from '@/lib/nav';

export default function ProfileScreen() {
  const { profile, setProfile } = useSession();
  const toast = useToast();
  const [name, setName] = useState(profile?.displayName ?? '');
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      backend
        .listHistory()
        .then(setHistory)
        .catch(() => setHistory([]));
    }, []),
  );

  if (!profile) {
    return (
      <Screen title="Profile">
        <View style={{ gap: space.sm, marginTop: space.md }}>
          <Button label="Create a profile" onPress={() => router.replace({ pathname: '/welcome', params: { next: 'profile' } })} />
          <Button
            label="Sign in with email"
            icon="mail-outline"
            variant="secondary"
            onPress={() => router.replace({ pathname: '/sign-in', params: { next: 'profile' } })}
          />
        </View>
      </Screen>
    );
  }

  const saveName = async (patch: { displayName?: string; avatarColor?: string }) => {
    setSaving(true);
    try {
      setProfile(await backend.updateProfile(patch));
      toast('Profile updated', { tone: 'success' });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const choosePhoto = async () => {
    setPhotoBusy(true);
    try {
      const jpeg = await pickAvatar();
      if (!jpeg) return;
      setProfile(await backend.setAvatar(jpeg));
      toast('Profile picture updated', { tone: 'success', icon: 'camera' });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    if (!(await confirm('Remove profile picture?', 'Your initials and colour are shown instead.', 'Remove', true))) return;
    setPhotoBusy(true);
    try {
      setProfile(await backend.removeAvatar());
      toast('Profile picture removed', { tone: 'success' });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setPhotoBusy(false);
    }
  };

  const linked = (p: typeof profile) => {
    setProfile(p);
    toast('Email confirmed — your account is saved', { tone: 'success', icon: 'checkmark-circle' });
  };

  const signOut = async () => {
    const warn = profile.isAnonymous
      ? 'This is a guest account — signing out loses your history unless you add an email first.'
      : 'You can sign back in with your email.';
    if (!(await confirm('Sign out?', warn, 'Sign out', true))) return;
    await backend.signOut();
    await lastLobby.clear();
    setProfile(null);
    goHome();
  };

  const deleteAccount = async () => {
    const ok = await confirm(
      'Delete your account?',
      'This permanently deletes your profile, profile picture, email and your scores. Games you host are handed to another player so their history stays. ' +
        (profile.isPremium ? 'A store subscription is not cancelled automatically — cancel it in the App Store or Google Play. ' : '') +
        'This cannot be undone.',
      'Delete account',
      true,
    );
    if (!ok) return;
    setDeleting(true);
    try {
      await backend.deleteAccount();
      await lastLobby.clear();
      setProfile(null);
      toast('Your account has been deleted', { tone: 'success' });
      goHome();
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
      setDeleting(false);
    }
  };

  const wins = history?.filter((h) => h.myRank === 1).length ?? 0;
  const best = history?.reduce<number | null>((b, h) => (h.myToPar === null ? b : b === null ? h.myToPar : Math.min(b, h.myToPar)), null);

  return (
    <Screen eyebrow="Profile" title={profile.displayName}>
      <Row gap={space.lg} style={{ marginTop: space.sm }}>
        <Pressable
          onPress={choosePhoto}
          disabled={photoBusy}
          accessibilityRole="button"
          accessibilityLabel={profile.avatarUrl ? 'Change profile picture' : 'Add profile picture'}
          testID="avatar-button"
        >
          <Avatar name={profile.displayName} color={profile.avatarColor} uri={profile.avatarUrl} size={72} />
          <View style={styles.cameraBadge}>
            {photoBusy ? <ActivityIndicator size="small" color={colors.onLime} /> : <Ionicons name="camera" size={14} color={colors.onLime} />}
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          {profile.isPremium ? <Pill label="PREMIUM" tone="lime" icon="sparkles" /> : <Pill label="FREE" />}
          <T variant="small">{profile.isAnonymous ? 'Guest account' : profile.email}</T>
          <Row gap={space.md}>
            <Pressable onPress={choosePhoto} disabled={photoBusy} accessibilityRole="button" hitSlop={8}>
              <T variant="small" color={colors.lime}>
                {profile.avatarUrl ? 'Change photo' : 'Add photo'}
              </T>
            </Pressable>
            {profile.avatarUrl ? (
              <Pressable onPress={removePhoto} disabled={photoBusy} accessibilityRole="button" hitSlop={8}>
                <T variant="small" color={colors.textMuted}>
                  Remove
                </T>
              </Pressable>
            ) : null}
          </Row>
        </View>
      </Row>

      <Row gap={space.sm} style={{ marginTop: space.xl }}>
        <Stat label="Games" value={history ? String(history.length) : '–'} />
        <Stat label="Wins" value={history ? String(wins) : '–'} />
        <Stat label="Best" value={best === null || best === undefined ? '–' : formatToPar(best)} />
      </Row>

      <SectionLabel>Game history</SectionLabel>
      {history === null ? (
        <ActivityIndicator color={colors.lime} />
      ) : history.length === 0 ? (
        <Card>
          <T variant="small">Finished games appear here. Your first round is waiting.</T>
        </Card>
      ) : (
        <View style={{ gap: space.sm }}>
          {history.map((h) => (
            <Pressable key={h.lobbyId} onPress={() => router.push(`/results/${h.lobbyId}`)} accessibilityRole="button" style={styles.historyRow}>
              <View style={[styles.rankBadge, h.myRank === 1 && { backgroundColor: colors.lime }]}>
                {h.myRank === 1 ? (
                  <Ionicons name="trophy" size={16} color={colors.onLime} />
                ) : (
                  <T style={{ fontFamily: fonts.mono, fontSize: 15, color: colors.text }}>{h.myRank ?? '–'}</T>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" numberOfLines={1}>
                  {h.gameName ?? `${h.holes}-hole ${DIFFICULTY_INFO[h.difficulty].label.toLowerCase()} course`}
                </T>
                <T variant="small" numberOfLines={1}>
                  {new Date(h.finishedAt).toLocaleDateString()} · {h.playerCount} players · winner {h.winnerName ?? '—'}
                </T>
              </View>
              <T style={{ fontFamily: fonts.mono, fontSize: 18, color: colors.text }}>{h.myToPar === null ? '–' : formatToPar(h.myToPar)}</T>
            </Pressable>
          ))}
        </View>
      )}

      <SectionLabel>Edit profile</SectionLabel>
      <Field label="Display name" value={name} onChangeText={setName} maxLength={24} />
      <Row gap={space.md} style={{ flexWrap: 'wrap', marginTop: space.lg }}>
        {avatarColors.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="radio"
            accessibilityState={{ selected: c === profile.avatarColor }}
            accessibilityLabel={`Colour ${c}`}
            onPress={() => saveName({ avatarColor: c })}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: 3, borderColor: c === profile.avatarColor ? colors.text : 'transparent' }}
          />
        ))}
      </Row>
      <Button
        label="Save name"
        variant="secondary"
        size="md"
        onPress={() => saveName({ displayName: name })}
        loading={saving}
        disabled={!name.trim() || name.trim() === profile.displayName}
        style={{ marginTop: space.lg }}
      />

      <SectionLabel>Account</SectionLabel>
      {config.devMode ? (
        <Banner
          tone="amber"
          icon="flask-outline"
          title="Dev mode"
          body="Your profile and games are stored on this device. Email sign-in is simulated: no email is sent and the code is always 123456."
          style={{ marginBottom: space.md }}
        />
      ) : null}
      {profile.isAnonymous ? (
        <Card>
          <T variant="bodyStrong">Keep your history</T>
          <T variant="small" style={{ marginBottom: space.md }}>
            Add an email to turn this guest account into a permanent one. We email you a code to confirm it; after that you can sign in on other devices.
          </T>
          <EmailCodeForm
            sendLabel="Send code"
            confirmLabel="Confirm email"
            sendCode={(e) => backend.linkEmail(e)}
            verifyCode={(e, code) => backend.confirmLinkEmail(e, code)}
            onVerified={linked}
          />
          <Pressable onPress={() => router.push({ pathname: '/sign-in', params: { next: 'profile' } })} accessibilityRole="button" hitSlop={8} style={{ marginTop: space.lg }}>
            <T variant="small" color={colors.textMuted}>
              Already have an account? <T variant="small" color={colors.lime}>Sign in</T>
            </T>
          </Pressable>
        </Card>
      ) : (
        <Card>
          <T variant="small">Signed in as {profile.email}</T>
        </Card>
      )}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button label={profile.isPremium ? 'Premium details' : 'Get Premium'} icon="sparkles" variant="secondary" onPress={() => router.push('/premium')} />
        <Button label="Sign out" icon="log-out-outline" variant="danger" onPress={signOut} />
        <Button label="Delete account" icon="trash-outline" variant="ghost" size="md" onPress={deleteAccount} loading={deleting} testID="delete-account" />
      </View>
      <View style={{ marginTop: space.lg }}>
        <LegalLinks align="center" />
      </View>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <T style={{ fontFamily: fonts.mono, fontSize: 24, color: colors.text }}>{value}</T>
      <T variant="label">{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.bg,
  },
  rankBadge: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
});
