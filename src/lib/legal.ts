/**
 * Privacy policy and terms of use — DRAFTS. Have them reviewed before release.
 *
 * Fill in the placeholders below. While any of them still starts with "[", the in-app pages show a
 * "Draft" banner. The same text is served on web at /privacy and /terms, which gives you the
 * public URLs App Store Connect and Google Play Console ask for (the web host must rewrite unknown
 * paths to index.html, since the web build is a single-page app).
 */
export const LEGAL = {
  /** Who is responsible for the app (data controller): name or company, CVR number, address. */
  owner: '[Your name or company, CVR no., address]',
  /** Where users write about privacy, deletion and support. */
  contactEmail: '[privacy@your-domain.example]',
  /** Supabase project region (Supabase → Project settings → General). This project is eu-west-1. */
  supabaseRegion: 'the EU (Ireland)',
  /** Governing law / venue for the terms. */
  jurisdiction: 'Denmark',
  /** Date these texts last changed. */
  updated: '15 December 2026',
} as const;

export const LEGAL_IS_DRAFT = Object.values(LEGAL).some((v) => v.startsWith('['));

export interface LegalSection {
  heading: string;
  body?: string[];
  bullets?: string[];
}

export interface LegalDocument {
  title: string;
  intro: string;
  sections: LegalSection[];
}

export const PRIVACY_POLICY: LegalDocument = {
  title: 'Privacy policy',
  intro: `This policy explains what Drink & Drive? ("the app", "we") collects, why, who helps us process it and what you can do about it. ${LEGAL.owner} is the data controller. Questions: ${LEGAL.contactEmail}.`,
  sections: [
    {
      heading: 'What we collect',
      bullets: [
        'Account: a random user id. You start as a guest; no email is needed to play.',
        'Email address — only if you add one to keep your account or sign in on another device. We use it to send one-time codes to confirm the address and to sign in, never for marketing.',
        'Profile: the display name and colour you choose, and a profile picture if you add one.',
        'Games: lobbies you create or join, the route, your scores, and who entered a score. Players in the same lobby see each other’s names, pictures and scores.',
        'Location: only with your permission. When you tap "Use my location" while planning a route, the position is used to find nearby venues and is saved as the starting point of that game. If you have already allowed location access, the app also uses your current position, without saving it, to centre an empty map and to suggest places near you while you type a starting point. We do not track your location in the background.',
        'Purchases: if you buy Premium, the App Store or Google Play handles payment. We receive the purchase status (not your card details) through RevenueCat.',
        'Technical data: our servers record IP addresses, request times and errors in short-lived logs, and we count requests per user to stop abuse (rate limiting).',
      ],
    },
    {
      heading: 'Why we use it (legal basis)',
      bullets: [
        'To run the game you ask for — accounts, lobbies, scores, history, Premium (contract, GDPR art. 6(1)(b)).',
        'Location and profile picture: only because you choose to share them (consent, art. 6(1)(a)). You can withdraw it anytime in your phone settings or by removing the picture.',
        'Security, abuse prevention and fixing errors (legitimate interest, art. 6(1)(f)).',
      ],
      body: ['We have no ads, no third-party analytics or tracking, and we never sell personal data.'],
    },
    {
      heading: 'Profile pictures are public by link',
      body: [
        'Profile pictures are stored so that anyone who has the picture’s web address can view it. The address is long and random and is shown only to players in your lobbies, but do not upload anything you would not want others to see.',
      ],
    },
    {
      heading: 'Services that process data for us',
      bullets: [
        `Supabase (database, sign-in, file storage, server functions). Data is stored in ${LEGAL.supabaseRegion}. Supabase sends the sign-in code emails.`,
        'Google Maps Platform (Places API, Routes API). When you plan a route, our server sends Google the start point, what you type in the starting-point search (and your approximate position, if you allowed location, so suggestions are nearby) and venue locations — not your name, email or user id. Venue names, addresses, ratings and map links come from Google. Google’s privacy policy: policies.google.com/privacy.',
        'Google Maps maps: where the app shows a Google map, the map is loaded directly from Google (the Google Maps SDK on your phone, or the Maps JavaScript API in your browser on the web version), so Google sees your IP address and the area shown.',
        'RevenueCat (purchase status). Linked to your random user id. Apple and Google process the payment itself under their own privacy policies.',
      ],
      body: [
        'Google and RevenueCat are based in the USA. Transfers rely on the EU–US Data Privacy Framework and/or the EU Standard Contractual Clauses.',
      ],
    },
    {
      heading: 'How long we keep it',
      bullets: [
        'Account, profile and game history: until you delete your account.',
        'When you delete your account we delete your profile, email, profile pictures, your scores and your RevenueCat customer record straight away. Games you hosted are handed to another player so their history stays; your name disappears from them.',
        'Server logs and rate-limit counters: kept for a short period only.',
      ],
    },
    {
      heading: 'Your rights',
      bullets: [
        'Delete your account at any time: Profile → Delete account.',
        'Change your name, colour and picture in your profile.',
        `Ask for a copy of your data, correction, restriction or to object: write to ${LEGAL.contactEmail}.`,
        'Complain to the Danish Data Protection Agency (Datatilsynet, datatilsynet.dk) or your local authority.',
      ],
    },
    {
      heading: 'Age',
      body: ['The app is for people who are of legal drinking age where they play, and at least 18. We do not knowingly collect data from children.'],
    },
    {
      heading: 'Changes',
      body: [`We will update this page when the app changes how it handles data. Last updated: ${LEGAL.updated}.`],
    },
  ],
};

export const TERMS_OF_USE: LegalDocument = {
  title: 'Terms of use',
  intro: `These terms apply when you use Drink & Drive? ("the app"), provided by ${LEGAL.owner}. By using the app you accept them. Contact: ${LEGAL.contactEmail}.`,
  sections: [
    {
      heading: 'Play responsibly',
      bullets: [
        'You must be at least 18 and of legal drinking age where you play.',
        'Never drive after drinking. The game is played on foot — the "Drive" is a golf joke.',
        'Any drink counts, including non-alcoholic ones. Nobody has to drink, and you can stop at any time.',
        'Follow local laws and venue rules, and watch out for traffic when walking between venues.',
        'Walking routes and venue information come from Google and may be wrong or out of date. Check opening hours and use your own judgement.',
      ],
    },
    {
      heading: 'Your account',
      bullets: [
        'Guest accounts live on your device. If you sign out or lose the device before adding an email, the account cannot be recovered.',
        'Keep access to your email: it is how you sign in.',
        'Pick a display name and picture that are not offensive, unlawful or someone else’s. Hosts can remove players from a lobby, and we may remove content or accounts that break these terms.',
        'You can delete your account at any time in your profile.',
      ],
    },
    {
      heading: 'Premium',
      bullets: [
        'Premium is an auto-renewing subscription bought through the App Store or Google Play. The price and period are shown before you buy.',
        'Payment is charged to your store account at confirmation. The subscription renews automatically unless it is cancelled at least 24 hours before the end of the period.',
        'Manage or cancel it in your App Store or Google Play account settings. Deleting your account does not cancel the subscription.',
        'Refunds are handled by Apple or Google under their rules.',
        'When you host with Premium, everyone in your lobby gets the Premium features for that game.',
      ],
    },
    {
      heading: 'The app',
      bullets: [
        'The app is provided as is, and features may change. It is in beta, so expect bugs.',
        'Map data © Google. Use of Google Maps features is also subject to the Google Maps Terms of Service (maps.google.com/help/terms_maps) and Google’s privacy policy.',
        'To the extent the law allows, we are not liable for indirect losses or for what happens on a night out. Nothing in these terms limits your rights as a consumer.',
      ],
    },
    {
      heading: 'Apple',
      body: [
        'If you got the app from the App Store, Apple’s Standard Licensed Application End User License Agreement (apple.com/legal/internet-services/itunes/dev/stdeula) also applies. Apple is not responsible for the app or its support.',
      ],
    },
    {
      heading: 'Law and changes',
      body: [
        `These terms are governed by the laws of ${LEGAL.jurisdiction}. We may update them; if a change matters, we will tell you in the app. Last updated: ${LEGAL.updated}.`,
      ],
    },
  ],
};
