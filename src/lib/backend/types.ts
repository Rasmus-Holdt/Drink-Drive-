import type {
  GameSettings,
  HistoryItem,
  LatLng,
  LobbyState,
  PlaceSuggestion,
  Profile,
  RouteLeg,
  ScoreInput,
  StartArea,
  Venue,
  VenueMix,
} from '../types';
import { FREE_MAX_PLAYERS, PREMIUM_MAX_PLAYERS } from '../game/rules';

export type BackendMode = 'supabase' | 'dev';

export interface VenueSearch extends LatLng {
  radius: number;
  mix: VenueMix;
  minRating: number;
}

/** Codes thrown by the backend so the UI can show friendly messages. */
export type BackendErrorCode =
  | 'LOBBY_NOT_FOUND'
  | 'LOBBY_FULL'
  | 'BANNED'
  | 'GAME_IN_PROGRESS'
  | 'GAME_FINISHED'
  | 'NOT_MEMBER'
  | 'NOT_HOST'
  | 'INVALID_CODE'
  | 'INVALID_STATE'
  | 'ROUTE_INCOMPLETE'
  | 'PREMIUM_REQUIRED'
  | 'BILLING_UNAVAILABLE'
  | 'INVALID_PROMO'
  | 'MAPS_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'IMAGE_TOO_LARGE'
  | 'PURCHASE_CANCELLED'
  | 'INVALID_OTP'
  | 'NO_ACCOUNT'
  | 'EMAIL_IN_USE'
  | 'INVALID_EMAIL'
  | 'NETWORK'
  | 'UNKNOWN';

export class BackendError extends Error {
  constructor(
    public code: BackendErrorCode,
    message?: string,
  ) {
    super(message ?? friendlyMessage(code));
  }
}

export function friendlyMessage(code: BackendErrorCode): string {
  switch (code) {
    case 'LOBBY_NOT_FOUND':
      return "No lobby with that code. Double-check it with your host.";
    case 'LOBBY_FULL':
      return `That lobby is full (${PREMIUM_MAX_PLAYERS} players max).`;
    case 'BANNED':
      return 'The host removed you from this lobby, so you can’t rejoin it.';
    case 'RATE_LIMITED':
      return 'Too many requests. Wait a minute and try again.';
    case 'IMAGE_TOO_LARGE':
      return 'That picture is too large. Try another one.';
    case 'GAME_IN_PROGRESS':
      return 'That game has already teed off. Ask the host to start a rematch.';
    case 'GAME_FINISHED':
      return 'That game is already finished.';
    case 'NOT_MEMBER':
      return "You're not in this lobby anymore.";
    case 'NOT_HOST':
      return 'Only the host can do that.';
    case 'INVALID_CODE':
      return 'Lobby codes are 6 characters — letters and numbers.';
    case 'INVALID_STATE':
      return 'The game moved on — refreshing.';
    case 'ROUTE_INCOMPLETE':
      return 'Generate and confirm a route before teeing off.';
    case 'PREMIUM_REQUIRED':
      return 'That feature needs the host to have Premium.';
    case 'BILLING_UNAVAILABLE':
      return 'In-app purchases are not configured for this build yet.';
    case 'PURCHASE_CANCELLED':
      return 'Purchase cancelled.';
    case 'INVALID_OTP':
      return 'That code is wrong or has expired. Check the latest email or send a new code.';
    case 'NO_ACCOUNT':
      return 'No account uses that email. Play as a guest and add your email in your profile.';
    case 'EMAIL_IN_USE':
      return 'That email already belongs to an account. Sign in with it instead.';
    case 'INVALID_EMAIL':
      return "That doesn't look like a valid email address.";
    case 'INVALID_PROMO':
      return "That code isn't valid.";
    case 'MAPS_UNAVAILABLE':
      return 'Venue search is unavailable right now. Try again in a moment.';
    case 'NETWORK':
      return 'Connection problem. Check your signal and try again.';
    default:
      return 'Something went wrong. Try again.';
  }
}

/** A full lobby. A free lobby says the host could make room with Premium. */
export function lobbyFullError(premium: boolean): BackendError {
  return new BackendError(
    'LOBBY_FULL',
    premium
      ? undefined
      : `That lobby is full. Free lobbies have room for ${FREE_MAX_PLAYERS} players. With Premium, the host can have up to ${PREMIUM_MAX_PLAYERS}.`,
  );
}

export interface HoleInput {
  number: number;
  par: number;
  venue: Venue;
  challenge: string | null;
  leg: RouteLeg | null;
}

export interface Backend {
  mode: BackendMode;

  // Auth & profile
  getProfile(): Promise<Profile | null>;
  signIn(displayName: string, avatarColor: string): Promise<Profile>;
  updateProfile(patch: { displayName?: string; avatarColor?: string }): Promise<Profile>;
  /** Sets the profile picture from a square JPEG (base64, no data: prefix). */
  setAvatar(jpegBase64: string): Promise<Profile>;
  removeAvatar(): Promise<Profile>;
  /** Guest → permanent account, step 1: emails a confirmation code to the new address. */
  linkEmail(email: string): Promise<void>;
  /** Step 2: confirms the address with the emailed code. Keeps the same user id and history. */
  confirmLinkEmail(email: string, code: string): Promise<Profile>;
  /** Sign in to an existing account, step 1: emails a one-time code. Never creates an account. */
  sendLoginCode(email: string): Promise<void>;
  /** Step 2: signs in with the code. Replaces the current session (a guest session is left behind). */
  verifyLoginCode(email: string, code: string): Promise<Profile>;
  signOut(): Promise<void>;
  /** Permanently deletes the account, its profile pictures and the player's own scores. */
  deleteAccount(): Promise<void>;
  onAuthChange(cb: () => void): () => void;

  // Lobby lifecycle
  createLobby(): Promise<string>;
  joinLobby(code: string): Promise<string>;
  leaveLobby(lobbyId: string): Promise<void>;
  kickPlayer(lobbyId: string, userId: string): Promise<void>;
  getLobbyState(lobbyId: string): Promise<LobbyState>;
  subscribeLobby(lobbyId: string, onChange: () => void): () => void;
  updateSettings(lobbyId: string, settings: GameSettings): Promise<void>;
  setRoute(lobbyId: string, holes: HoleInput[], alternates: Venue[]): Promise<void>;
  clearRoute(lobbyId: string): Promise<void>;
  startGame(lobbyId: string): Promise<void>;
  submitScore(lobbyId: string, holeNumber: number, userId: string, input: ScoreInput): Promise<void>;
  /** Moves on from `fromHole` (the hole the host's screen shows). Does nothing if the game already moved. */
  advanceHole(lobbyId: string, fromHole: number): Promise<void>;
  /** Steps back one hole from `fromHole`, the same way. */
  previousHole(lobbyId: string, fromHole: number): Promise<void>;
  rematch(lobbyId: string): Promise<string>;
  listHistory(): Promise<HistoryItem[]>;

  // Maps (proxied server-side in production)
  searchVenues(params: VenueSearch): Promise<Venue[]>;
  searchStartArea(query: string, near?: LatLng): Promise<StartArea[]>;
  /** Suggestions while typing. Calls with the same `sessionToken` up to `locateSuggestion` are one session. */
  suggestStartAreas(input: string, sessionToken: string, near?: LatLng): Promise<PlaceSuggestion[]>;
  /** Coordinates for a picked suggestion. Ends the session: use a new token for the next search. */
  locateSuggestion(suggestion: PlaceSuggestion, sessionToken: string): Promise<StartArea>;
  walkingRoute(points: LatLng[]): Promise<RouteLeg[]>;

  // Premium
  purchasePremium(): Promise<Profile>;
  restorePurchases(): Promise<Profile>;
  redeemPromo(code: string): Promise<Profile>;
}
