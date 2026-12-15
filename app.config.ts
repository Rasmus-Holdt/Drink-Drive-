import type { ExpoConfig } from 'expo/config';

// Native Google Maps SDK keys are *client* keys by Google's design: restrict them
// to this app's bundle id / package name in Google Cloud Console. The server key used
// for Places + Routes lives only in Supabase Edge Function secrets.
const iosMapsKey = process.env.GOOGLE_MAPS_IOS_KEY;
const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
// From `npx eas-cli@latest init` (it can't edit a dynamic app.config.ts, so it prints the id):
// put it in .env.local and in the EAS environment as EAS_PROJECT_ID.
const easProjectId = process.env.EAS_PROJECT_ID;
// With a web address, invite links are https://<host>/join?code=…. These settings make that link open
// the installed app (universal links / app links) instead of the browser. The domain must also serve
// /.well-known/apple-app-site-association and /.well-known/assetlinks.json (see README).
const webHost = (() => {
  try {
    return process.env.EXPO_PUBLIC_WEB_URL ? new URL(process.env.EXPO_PUBLIC_WEB_URL).host : null;
  } catch {
    return null;
  }
})();

const config: ExpoConfig = {
  name: 'Drink & Drive?',
  slug: 'drink-and-drive',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'drinkdrive',
  userInterfaceStyle: 'dark',
  backgroundColor: '#07080A',
  ios: {
    bundleIdentifier: 'app.drinkdrive.game',
    // Only standard HTTPS (Supabase, Google, RevenueCat): exempt, so no export-compliance question per build.
    config: { usesNonExemptEncryption: false },
    ...(webHost ? { associatedDomains: [`applinks:${webHost}`] } : {}),
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'Drink & Drive? uses your location to find venues near your starting point and plan a walking route.',
    },
  },
  android: {
    package: 'app.drinkdrive.game',
    adaptiveIcon: {
      backgroundColor: '#07080A',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
    ...(webHost
      ? {
          intentFilters: [
            {
              action: 'VIEW',
              autoVerify: true,
              data: [{ scheme: 'https', host: webHost, pathPrefix: '/join' }],
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ],
        }
      : {}),
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    // The maps plugin wires the keys in (Podfile gets react-native-maps/Google, the iOS key goes to
    // AppDelegate, the Android key to AndroidManifest). Not ios.config.googleMapsApiKey: that adds a
    // 'react-native-google-maps' pod that react-native-maps 1.29 no longer ships.
    ['react-native-maps', { iosGoogleMapsApiKey: iosMapsKey, androidGoogleMapsApiKey: androidMapsKey }],
    'expo-font',
    [
      'expo-splash-screen',
      { backgroundColor: '#07080A', image: './assets/images/splash-icon.png', imageWidth: 220 },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'Drink & Drive? lets you pick a photo from your library to use as your profile picture.',
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Drink & Drive? uses your location to find venues near your starting point and plan a walking route.',
      },
    ],
  ],
  extra: {
    // Per platform: without its key a platform shows the route schematic (never Apple Maps).
    googleMapsIos: Boolean(iosMapsKey),
    googleMapsAndroid: Boolean(androidMapsKey),
    ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
  },
  experiments: { typedRoutes: true, reactCompiler: true },
};

export default config;
