import Constants from 'expo-constants';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

export const config = {
  supabaseUrl: url,
  /** The anon key is public by design; Row Level Security protects the data. */
  supabaseAnonKey: anonKey,
  /** Without Supabase credentials the app runs in a clearly-labelled local DEV MODE. */
  devMode: !url || !anonKey,
  /**
   * Google map tiles need a key per platform. Google places may only be shown on a Google map, so
   * without the key for this platform the app shows the route schematic instead of Apple Maps.
   */
  googleMapsIos: Boolean(Constants.expoConfig?.extra?.googleMapsIos),
  googleMapsAndroid: Boolean(Constants.expoConfig?.extra?.googleMapsAndroid),
  /**
   * Browser key for the Maps JavaScript API (web only). It is visible to anyone, so restrict it in Google
   * Cloud to the Maps JavaScript API and your web domains. Without it, web shows the route schematic.
   */
  googleMapsWebKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY?.trim() ?? '',
  /** Public address of the web app (e.g. https://drinkdrive.app), used for invite links. Optional. */
  webUrl: process.env.EXPO_PUBLIC_WEB_URL?.trim().replace(/\/+$/, '') ?? '',
  /** RevenueCat public SDK keys (safe to ship). Without them the Upgrade button says billing isn't set up. */
  revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim() ?? '',
  revenueCatAndroidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim() ?? '',
} as const;
