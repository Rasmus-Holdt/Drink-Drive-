import { router, useLocalSearchParams } from 'expo-router';

import { EmailCodeForm } from '@/components/EmailCodeForm';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Banner, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { useSession } from '@/lib/hooks/session';
import { lastLobby } from '@/lib/lastLobby';
import { space } from '@/lib/theme';
import type { Profile } from '@/lib/types';
import { goHome } from '@/lib/nav';

export default function SignIn() {
  const { next, code } = useLocalSearchParams<{ next?: string; code?: string }>();
  const { profile, setProfile } = useSession();
  const toast = useToast();

  const done = async (signedIn: Profile) => {
    await lastLobby.clear();
    setProfile(signedIn);
    toast(`Welcome back, ${signedIn.displayName}`, { tone: 'success' });
    // Carry on with what the user was doing before they chose to sign in.
    if (next === 'create') {
      try {
        const id = await backend.createLobby();
        await lastLobby.set(id);
        router.replace(`/lobby/${id}`);
      } catch (e) {
        toast((e as Error).message, { tone: 'error' });
        goHome();
      }
    } else if (next === 'join') router.replace({ pathname: '/join', params: code ? { code } : {} });
    else if (next === 'profile') router.replace('/profile');
    else goHome();
  };

  return (
    <Screen eyebrow="Welcome back" title="Sign in with email">
      <T variant="small" style={{ marginTop: space.sm, marginBottom: space.xl }}>
        For accounts that already have an email. We send you a one-time code — no password needed.
      </T>
      {profile?.isAnonymous ? (
        <Banner
          tone="amber"
          icon="warning-outline"
          title="You're playing as a guest"
          body="Signing in switches to your email account. This guest's games are not moved over. To keep them, add an email in your profile instead."
          style={{ marginBottom: space.xl }}
        />
      ) : null}
      <EmailCodeForm
        sendLabel="Email me a code"
        confirmLabel="Sign in"
        sendCode={(email) => backend.sendLoginCode(email)}
        verifyCode={(email, code) => backend.verifyLoginCode(email, code)}
        onVerified={done}
      />
    </Screen>
  );
}
