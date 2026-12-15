import * as Linking from 'expo-linking';

import { config } from './config';

/**
 * A link that opens the Join screen with the lobby code filled in. With EXPO_PUBLIC_WEB_URL set it is an
 * https link (tappable in every chat app; opens the web app). Otherwise it uses the current web address,
 * or the app's own drinkdrive:// link in the phone app.
 */
export function inviteLink(code: string): string {
  if (config.webUrl) return `${config.webUrl}/join?code=${encodeURIComponent(code)}`;
  return Linking.createURL('/join', { queryParams: { code } });
}

export function inviteMessage(code: string): string {
  return `Join my Drink & Drive? pub golf game!\n${inviteLink(code)}\n\nOr open the app → Join with code: ${code}`;
}
