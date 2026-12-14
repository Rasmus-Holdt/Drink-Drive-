import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { Field } from '@/components/Field';
import { LegalLinks } from '@/components/Legal';
import { Screen } from '@/components/Screen';
import { useToast } from '@/components/Toast';
import { Banner, Button, Card, Row, SectionLabel, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { config } from '@/lib/config';
import { DEV_PROMO_CODE } from '@/lib/backend/dev';
import { billing } from '@/lib/billing';
import { introLine, periodLabel, priceLine, type PremiumOffer } from '@/lib/billingOffer';
import { useSession } from '@/lib/hooks/session';
import { colors, fonts, radius, space } from '@/lib/theme';

// App Store / Google Play rules: digital upgrades in the native apps go through store billing only,
// so the promo-code field exists on web alone.
const PROMO_CODES_ENABLED = Platform.OS === 'web';

const FEATURES: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; free: boolean }[] = [
  { icon: 'people', title: 'Lobbies & multiplayer', body: 'Create, invite, live leaderboard', free: true },
  { icon: 'map', title: 'Real venues & walking routes', body: 'Google Places + Routes', free: true },
  { icon: 'golf', title: 'Up to 9 holes', body: 'Full par system, all difficulties', free: true },
  { icon: 'flash', title: 'Challenge cards', body: 'A social challenge on every hole', free: false },
  { icon: 'refresh', title: 'Mulligans & hazards', body: 'Special rules for a spicier round', free: false },
  { icon: 'albums', title: '18-hole courses', body: 'For the full tour', free: false },
  { icon: 'create', title: 'Custom tournament name', body: 'On the board and share card', free: false },
  { icon: 'stats-chart', title: 'Advanced stats', body: 'Streaks, best holes, challenge records', free: false },
];

export default function Premium() {
  const { profile, setProfile } = useSession();
  const toast = useToast();
  const [promo, setPromo] = useState('');
  const [busy, setBusy] = useState<'buy' | 'promo' | 'restore' | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  // Store price and period, loaded from RevenueCat. Store rules: show them before the buy button works.
  const [offer, setOffer] = useState<PremiumOffer | 'loading' | 'error' | null>(billing.available ? 'loading' : null);
  const profileId = profile?.id ?? null;

  useEffect(() => {
    if (!billing.available) return;
    let cancelled = false;
    billing.getOffer(profileId).then(
      (o) => !cancelled && setOffer(o),
      () => !cancelled && setOffer('error'),
    );
    return () => {
      cancelled = true;
    };
  }, [profileId]);
  const loadedOffer = offer && typeof offer === 'object' ? offer : null;

  const requireProfile = () => {
    if (!profile) {
      router.push({ pathname: '/welcome', params: { next: 'profile' } });
      return false;
    }
    return true;
  };

  const buy = async () => {
    if (!requireProfile()) return;
    setBusy('buy');
    try {
      const p = await backend.purchasePremium();
      setProfile(p);
      toast('Premium unlocked for your lobbies', { tone: 'success', icon: 'sparkles' });
    } catch (e) {
      if ((e as { code?: string }).code !== 'PURCHASE_CANCELLED') toast((e as Error).message, { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    if (!requireProfile()) return;
    setBusy('restore');
    try {
      const p = await backend.restorePurchases();
      setProfile(p);
      toast(p.isPremium ? 'Purchases restored. Premium is active.' : 'No Premium purchase found for this account.', {
        tone: p.isPremium ? 'success' : 'default',
        icon: p.isPremium ? 'sparkles' : 'information-circle',
      });
    } catch (e) {
      toast((e as Error).message, { tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const redeem = async () => {
    if (!requireProfile()) return;
    setBusy('promo');
    setPromoError(null);
    try {
      const p = await backend.redeemPromo(promo);
      setProfile(p);
      setPromo('');
      toast('Code redeemed — Premium active', { tone: 'success', icon: 'sparkles' });
    } catch (e) {
      setPromoError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const active = profile?.isPremium;

  return (
    <Screen
      eyebrow="Drink & Drive? Premium"
      title={active ? "You're Premium" : 'Upgrade the whole lobby'}
      footer={
        active ? (
          <Button label="Done" icon="checkmark" onPress={() => router.back()} />
        ) : (
          <Button
            label={
              config.devMode && !billing.available
                ? 'Simulate purchase (dev mode)'
                : loadedOffer
                  ? `Subscribe for ${loadedOffer.priceString}${periodLabel(loadedOffer.period) ? ` / ${periodLabel(loadedOffer.period)}` : ''}`
                  : 'Upgrade to Premium'
            }
            icon="sparkles"
            onPress={buy}
            loading={busy === 'buy'}
            disabled={billing.available && !loadedOffer}
            testID="buy-premium"
          />
        )
      }
    >
      <View style={styles.hostNote}>
        <View style={styles.hostIcon}>
          <Ionicons name="flag" size={18} color={colors.onLime} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="heading">Only the host pays</T>
          <T variant="small">
            When you host with Premium, every player in your lobby gets the Premium features — no one else needs to buy anything.
          </T>
        </View>
      </View>

      {!active && billing.available ? (
        <Card style={{ marginTop: space.lg }}>
          {offer === 'loading' ? (
            <ActivityIndicator color={colors.lime} />
          ) : offer === 'error' || !loadedOffer ? (
            <T variant="small">Couldn&apos;t load the price from the store. Check your connection and open this page again.</T>
          ) : (
            <View style={{ gap: space.xs }}>
              <T variant="label">Premium subscription</T>
              <T style={{ fontFamily: fonts.mono, fontSize: 26, color: colors.text }} testID="premium-price">
                {priceLine(loadedOffer)}
              </T>
              {introLine(loadedOffer) ? <T variant="small" color={colors.lime}>{introLine(loadedOffer)}</T> : null}
              <T variant="small" style={{ marginTop: space.sm }}>
                {loadedOffer.period
                  ? `Auto-renews every ${periodLabel(loadedOffer.period)} until cancelled. Payment is charged to your ${Platform.OS === 'ios' ? 'Apple ID' : 'Google Play'} account at confirmation. Cancel at least 24 hours before the period ends to avoid renewal. Manage it in your ${Platform.OS === 'ios' ? 'App Store' : 'Google Play'} account settings.`
                  : `One-time purchase, charged to your ${Platform.OS === 'ios' ? 'Apple ID' : 'Google Play'} account.`}
              </T>
            </View>
          )}
        </Card>
      ) : null}

      {active && (
        <Banner tone="lime" icon="checkmark-circle" title="Premium is active on your account" body="Host a lobby and the toggles in Game settings are unlocked for everyone." style={{ marginTop: space.lg }} />
      )}

      <SectionLabel>What you get</SectionLabel>
      <Card padded={false}>
        <Row style={styles.tableHead}>
          <T variant="label" style={{ flex: 1 }}>
            Feature
          </T>
          <T variant="label" style={styles.col}>
            Free
          </T>
          <T variant="label" color={colors.lime} style={styles.col}>
            Pro
          </T>
        </Row>
        {FEATURES.map((f) => (
          <Row key={f.title} style={styles.tableRow} gap={space.md}>
            <Ionicons name={f.icon} size={18} color={f.free ? colors.textMuted : colors.lime} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{f.title}</T>
              <T variant="small">{f.body}</T>
            </View>
            <View style={styles.col}>
              {f.free ? <Ionicons name="checkmark" size={18} color={colors.textMuted} /> : <T color={colors.textFaint}>—</T>}
            </View>
            <View style={styles.col}>
              <Ionicons name="checkmark-circle" size={18} color={colors.lime} />
            </View>
          </Row>
        ))}
      </Card>

      <T variant="small" color={colors.textFaint} style={{ marginTop: space.md }}>
        The full game is free forever. Premium adds extras — it never gates playing with friends.
      </T>

      {!active && PROMO_CODES_ENABLED && (
        <>
          <SectionLabel>Have a code?</SectionLabel>
          <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Field
                placeholder="PROMO CODE"
                value={promo}
                onChangeText={(t) => {
                  setPromo(t.toUpperCase());
                  setPromoError(null);
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                error={promoError}
                hint={config.devMode ? `Dev mode test code: ${DEV_PROMO_CODE}` : undefined}
                style={{ fontFamily: fonts.mono, letterSpacing: 2 }}
              />
            </View>
            <Button label="Redeem" size="md" variant="secondary" onPress={redeem} loading={busy === 'promo'} disabled={promo.trim().length < 3} />
          </Row>
        </>
      )}

      {!active && (
        <>
          {!config.devMode && (
            <>
              <T variant="small" color={colors.textFaint} style={{ marginTop: space.lg }}>
                {billing.available
                  ? 'Subscriptions are billed through the App Store or Google Play and can be cancelled anytime in your store settings.'
                  : PROMO_CODES_ENABLED
                    ? 'Premium is bought in the iOS or Android app. You can still redeem a code here.'
                    : 'In-app purchases are not set up in this build yet.'}
              </T>
              {billing.available && (
                <Button
                  label="Restore purchases"
                  icon="refresh"
                  variant="ghost"
                  size="md"
                  onPress={restore}
                  loading={busy === 'restore'}
                  style={{ marginTop: space.md }}
                />
              )}
            </>
          )}
        </>
      )}

      <View style={{ marginTop: space.xl }}>
        <LegalLinks align="center" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hostNote: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: '#12160B',
    borderWidth: 1,
    borderColor: 'rgba(198,255,61,0.35)',
    marginTop: space.md,
  },
  hostIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  tableHead: { paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  tableRow: { paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  col: { width: 36, alignItems: 'center', textAlign: 'center' },
});
