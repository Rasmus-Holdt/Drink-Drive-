import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { Banner, Row, T } from '@/components/ui';
import { LEGAL, LEGAL_IS_DRAFT, type LegalDocument } from '@/lib/legal';
import { colors, space } from '@/lib/theme';

export function LegalDocumentScreen({ doc }: { doc: LegalDocument }) {
  return (
    <Screen eyebrow="Drink & Drive?" title={doc.title}>
      {LEGAL_IS_DRAFT ? (
        <Banner tone="amber" icon="document-text-outline" title="Draft" body="This text is a draft and is not final yet." style={{ marginTop: space.md }} />
      ) : null}
      <T variant="small" color={colors.textFaint} style={{ marginTop: space.md }}>
        Last updated {LEGAL.updated}
      </T>
      <T style={{ marginTop: space.lg }}>{doc.intro}</T>
      {doc.sections.map((s) => (
        <View key={s.heading} style={{ marginTop: space.xl, gap: space.sm }}>
          <T variant="heading" accessibilityRole="header">
            {s.heading}
          </T>
          {s.bullets?.map((b) => (
            <Row key={b} gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <T color={colors.lime}>•</T>
              <T style={{ flex: 1 }}>{b}</T>
            </Row>
          ))}
          {s.body?.map((p) => <T key={p}>{p}</T>)}
        </View>
      ))}
    </Screen>
  );
}

/** "Terms of use · Privacy policy" links, for the paywall, sign-up and profile. */
export function LegalLinks({ align = 'flex-start' }: { align?: 'flex-start' | 'center' }) {
  return (
    <Row gap={space.sm} style={{ justifyContent: align, flexWrap: 'wrap' }}>
      <Pressable onPress={() => router.push('/terms')} accessibilityRole="link" hitSlop={8} testID="link-terms">
        <T variant="small" color={colors.lime}>
          Terms of use
        </T>
      </Pressable>
      <T variant="small" color={colors.textFaint}>
        ·
      </T>
      <Pressable onPress={() => router.push('/privacy')} accessibilityRole="link" hitSlop={8} testID="link-privacy">
        <T variant="small" color={colors.lime}>
          Privacy policy
        </T>
      </Pressable>
    </Row>
  );
}
