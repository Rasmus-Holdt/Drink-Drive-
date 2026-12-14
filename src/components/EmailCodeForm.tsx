import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Field } from '@/components/Field';
import { useToast } from '@/components/Toast';
import { Button, Row, T } from '@/components/ui';
import { DEV_EMAIL_CODE } from '@/lib/backend/dev';
import { config } from '@/lib/config';
import type { Profile } from '@/lib/types';
import { colors, space } from '@/lib/theme';

const EMAIL_RE = /^\S+@\S+\.\S+$/;
// Supabase's email OTP length is configurable (6–10 digits).
const CODE_RE = /^\d{6,10}$/;

/**
 * Two-step email + one-time-code form: enter an email, get a code by email, type the code.
 * Used both to sign in and to confirm the email when a guest account is upgraded.
 */
export function EmailCodeForm({
  sendLabel,
  confirmLabel,
  sendCode,
  verifyCode,
  onVerified,
}: {
  sendLabel: string;
  confirmLabel: string;
  sendCode: (email: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<Profile>;
  onVerified: (profile: Profile) => void | Promise<void>;
}) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (to: string) => {
    setBusy(true);
    setError(null);
    try {
      await sendCode(to);
      setSentTo(to);
      setCode('');
      toast(config.devMode ? `Dev mode: no email sent, the code is ${DEV_EMAIL_CODE}` : `Code sent to ${to}`, {
        tone: 'success',
        icon: 'mail',
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!sentTo || !CODE_RE.test(code.trim())) return;
    setBusy(true);
    setError(null);
    try {
      await onVerified(await verifyCode(sentTo, code));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!sentTo) {
    const valid = EMAIL_RE.test(email.trim());
    return (
      <View>
        <Field
          label="Email"
          placeholder="you@example.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => valid && send(email.trim())}
          error={error}
          testID="email-input"
        />
        <Button label={sendLabel} size="md" icon="mail-outline" onPress={() => send(email.trim())} loading={busy} disabled={!valid} style={{ marginTop: space.md }} testID="email-send" />
      </View>
    );
  }

  return (
    <View>
      <T variant="small" style={{ marginBottom: space.md }}>
        We emailed a code to <T variant="small" color={colors.text}>{sentTo}</T>. It expires in about an hour.
      </T>
      <Field
        label="Code"
        placeholder="123456"
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={10}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={verify}
        error={error}
        testID="code-input"
      />
      <Button label={confirmLabel} size="md" onPress={verify} loading={busy} disabled={!CODE_RE.test(code.trim())} style={{ marginTop: space.md }} testID="code-confirm" />
      <Row gap={space.lg} style={{ marginTop: space.md }}>
        <Pressable onPress={() => send(sentTo)} disabled={busy} accessibilityRole="button" hitSlop={8}>
          <T variant="small" color={colors.lime}>
            Send a new code
          </T>
        </Pressable>
        <Pressable
          onPress={() => {
            setSentTo(null);
            setError(null);
          }}
          disabled={busy}
          accessibilityRole="button"
          hitSlop={8}
        >
          <T variant="small" color={colors.textMuted}>
            Use another email
          </T>
        </Pressable>
      </Row>
    </View>
  );
}
