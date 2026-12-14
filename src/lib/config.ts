import Constants from 'expo-constants';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

export const config = {
  supabaseUrl: url,
  /** The anon key is public by design; Row Level Security protects the data. */
  supabaseAnonKey: anonKey,
  /** Without Supabase credentials the app runs in a clearly-labelled local DEV MODE. */
  devMode: !url || !anonKey,
  /** Google map tiles need a key per platform; without one the app shows the route schematic. */
  googleMapsIos: Boolean(Constants.expoConfig?.extra?.googleMapsIos),
  googleMapsAndroid: Boolean(Constants.expoConfig?.extra?.googleMapsAndroid),
  /** RevenueCat public SDK keys (safe to ship). Without them the Upgrade button says billing isn't set up. */
  revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim() ?? '',
  revenueCatAndroidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim() ?? '',
} as const;
