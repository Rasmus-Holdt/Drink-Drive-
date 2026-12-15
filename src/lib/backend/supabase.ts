import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, FunctionsHttpError, isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { billing } from '../billing';
import { config } from '../config';
import type {
  GameSettings,
  HistoryItem,
  LatLng,
  LobbyState,
  PlaceSuggestion,
  Player,
  Profile,
  RouteLeg,
  ScoreInput,
  StartArea,
  Venue,
} from '../types';
import { suggestionLabel } from '../places';
import { lobbyChannelTopic } from './realtime';
import { BackendError, lobbyFullError, type Backend, type BackendErrorCode, type HoleInput, type VenueSearch } from './types';

const KNOWN_CODES: BackendErrorCode[] = [
  'LOBBY_NOT_FOUND',
  'LOBBY_FULL',
  'BANNED',
  'RATE_LIMITED',
  'BILLING_UNAVAILABLE',
  'GAME_IN_PROGRESS',
  'GAME_FINISHED',
  'NOT_MEMBER',
  'NOT_HOST',
  'INVALID_CODE',
  'INVALID_STATE',
  'ROUTE_INCOMPLETE',
  'PREMIUM_REQUIRED',
  'INVALID_PROMO',
  'MAPS_UNAVAILABLE',
];

const AVATAR_BUCKET = 'avatars';

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Maps Supabase Auth error codes (AuthApiError.code) to our codes. */
function authError(e: unknown): BackendError {
  const code = (e as { code?: string })?.code;
  switch (code) {
    case 'otp_expired':
      return new BackendError('INVALID_OTP');
    case 'otp_disabled': // signInWithOtp with shouldCreateUser: false and no such user
    case 'user_not_found':
    case 'signup_disabled':
      return new BackendError('NO_ACCOUNT');
    case 'email_exists':
      return new BackendError('EMAIL_IN_USE');
    case 'email_address_invalid':
    case 'validation_failed':
      return new BackendError('INVALID_EMAIL');
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return new BackendError('RATE_LIMITED');
  }
  return toBackendError(e);
}

function toBackendError(e: unknown): BackendError {
  if (e instanceof BackendError) return e;
  const msg = (e as { message?: string })?.message ?? '';
  if (msg.includes('LOBBY_FULL')) return lobbyFullError((e as { hint?: string }).hint !== 'FREE_LIMIT');
  if (msg.includes('MULLIGAN_USED')) return new BackendError('INVALID_STATE', 'Mulligan already used this game.');
  const code = KNOWN_CODES.find((c) => msg.includes(c));
  if (code) return new BackendError(code);
  if (/fetch|network|Failed to fetch|timeout/i.test(msg)) return new BackendError('NETWORK');
  return new BackendError('UNKNOWN', msg || undefined);
}

export class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient;

  constructor() {
    this.client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        storage: Platform.OS === 'web' ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
    });
    if (Platform.OS !== 'web') {
      // Pause token refresh in the background; resume when the app returns.
      AppState.addEventListener('change', (state) => {
        if (state === 'active') this.client.auth.startAutoRefresh();
        else this.client.auth.stopAutoRefresh();
      });
    }
  }

  private async rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) throw toBackendError(error);
    return data as T;
  }

  private async invoke<T>(fn: string, body: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.functions.invoke(fn, { body });
    if (error) {
      if (error instanceof FunctionsHttpError) {
        const payload = await error.context.json().catch(() => ({}));
        throw toBackendError({ message: payload?.error ?? (fn === 'places' || fn === 'walking-route' ? 'MAPS_UNAVAILABLE' : 'UNKNOWN') });
      }
      throw toBackendError(error);
    }
    return data as T;
  }

  private async userId(): Promise<string> {
    const { data } = await this.client.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new BackendError('UNKNOWN', 'Not signed in');
    return id;
  }

  // ── Auth & profile ────────────────────────────────────────────
  /** null only when nobody is signed in. A connection problem throws NETWORK instead. */
  async getProfile(): Promise<Profile | null> {
    const { data, error: sessionError } = await this.client.auth.getSession();
    // A token refresh that couldn't reach the server is not a sign-out: the session is still stored.
    if (sessionError && isAuthRetryableFetchError(sessionError)) throw new BackendError('NETWORK');
    const user = data.session?.user;
    if (!user) return null;
    const { data: row, error } = await this.client
      .from('profiles')
      .select('id, display_name, avatar_color, avatar_path, is_premium')
      .eq('id', user.id)
      .maybeSingle();
    if (error) throw toBackendError(error);
    if (!row) return null;
    return {
      id: row.id,
      displayName: row.display_name,
      avatarColor: row.avatar_color,
      avatarUrl: this.avatarUrl(row.avatar_path),
      isPremium: row.is_premium,
      email: user.email ?? null,
      isAnonymous: user.is_anonymous ?? !user.email,
    };
  }

  async signIn(displayName: string, avatarColor: string): Promise<Profile> {
    // Never start a second guest on top of an existing session: that would orphan the first one's
    // history and lobby seats. Reuse it and just set the name and colour.
    const { data } = await this.client.auth.getSession();
    if (data.session) return this.updateProfile({ displayName, avatarColor });
    const { error } = await this.client.auth.signInAnonymously({
      options: { data: { display_name: displayName, avatar_color: avatarColor } },
    });
    if (error) throw toBackendError(error);
    // The profile row is created by a trigger; make sure name/colour are set even if it already existed.
    return this.updateProfile({ displayName, avatarColor });
  }

  async updateProfile(patch: { displayName?: string; avatarColor?: string }): Promise<Profile> {
    const id = await this.userId();
    const update: Record<string, string> = {};
    if (patch.displayName !== undefined) update.display_name = patch.displayName.trim().slice(0, 24);
    if (patch.avatarColor !== undefined) update.avatar_color = patch.avatarColor;
    if (Object.keys(update).length) {
      const { error } = await this.client.from('profiles').update(update).eq('id', id);
      if (error) throw toBackendError(error);
    }
    const profile = await this.getProfile();
    if (!profile) throw new BackendError('UNKNOWN');
    return profile;
  }

  private avatarUrl(path: string | null | undefined): string | null {
    if (!path) return null;
    return this.client.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  private async currentAvatarPath(id: string): Promise<string | null> {
    const { data } = await this.client.from('profiles').select('avatar_path').eq('id', id).maybeSingle();
    return (data?.avatar_path as string | null | undefined) ?? null;
  }

  async setAvatar(jpegBase64: string): Promise<Profile> {
    const id = await this.userId();
    const bytes = base64ToBytes(jpegBase64);
    if (bytes.length > 512 * 1024) throw new BackendError('IMAGE_TOO_LARGE');
    // A new file name each time, so phones never show a cached old picture.
    const path = `${id}/avatar-${Date.now()}.jpg`;
    const previous = await this.currentAvatarPath(id);
    const { error: uploadError } = await this.client.storage
      .from(AVATAR_BUCKET)
      .upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
    if (uploadError) throw toBackendError(uploadError);
    const { error } = await this.client.from('profiles').update({ avatar_path: path }).eq('id', id);
    if (error) {
      await this.client.storage.from(AVATAR_BUCKET).remove([path]);
      throw toBackendError(error);
    }
    if (previous) await this.client.storage.from(AVATAR_BUCKET).remove([previous]);
    const profile = await this.getProfile();
    if (!profile) throw new BackendError('UNKNOWN');
    return profile;
  }

  async removeAvatar(): Promise<Profile> {
    const id = await this.userId();
    const previous = await this.currentAvatarPath(id);
    const { error } = await this.client.from('profiles').update({ avatar_path: null }).eq('id', id);
    if (error) throw toBackendError(error);
    if (previous) await this.client.storage.from(AVATAR_BUCKET).remove([previous]);
    const profile = await this.getProfile();
    if (!profile) throw new BackendError('UNKNOWN');
    return profile;
  }

  async linkEmail(email: string): Promise<void> {
    // Converts the anonymous account into a permanent one once the email is confirmed. Supabase
    // sends the "Change email address" template; it must show {{ .Token }} (see README).
    const { error } = await this.client.auth.updateUser({ email: email.trim().toLowerCase() });
    if (error) throw authError(error);
  }

  async confirmLinkEmail(email: string, code: string): Promise<Profile> {
    const { error } = await this.client.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.trim(),
      type: 'email_change',
    });
    if (error) throw authError(error);
    await this.client.auth.refreshSession();
    const profile = await this.getProfile();
    if (!profile) throw new BackendError('UNKNOWN');
    return profile;
  }

  async sendLoginCode(email: string): Promise<void> {
    // "Magic Link" template; it must show {{ .Token }} so the user gets a code, not only a link.
    const { error } = await this.client.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false },
    });
    if (error) throw authError(error);
  }

  async verifyLoginCode(email: string, code: string): Promise<Profile> {
    const { error } = await this.client.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    if (error) throw authError(error);
    const profile = await this.getProfile();
    if (!profile) throw new BackendError('UNKNOWN');
    return profile;
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut();
  }

  async deleteAccount(): Promise<void> {
    await this.invoke('delete-account', { confirm: 'DELETE' });
    // The user no longer exists server-side; just drop the local session.
    await this.client.auth.signOut({ scope: 'local' });
  }

  onAuthChange(cb: () => void): () => void {
    const { data } = this.client.auth.onAuthStateChange(() => cb());
    return () => data.subscription.unsubscribe();
  }

  // ── Lobby ─────────────────────────────────────────────────────
  createLobby() {
    return this.rpc<string>('create_lobby');
  }

  joinLobby(code: string) {
    return this.rpc<string>('join_lobby', { p_code: code });
  }

  async leaveLobby(lobbyId: string) {
    await this.rpc('leave_lobby', { p_lobby: lobbyId });
  }

  async kickPlayer(lobbyId: string, userId: string) {
    await this.rpc('kick_player', { p_lobby: lobbyId, p_user: userId });
  }

  async getLobbyState(lobbyId: string): Promise<LobbyState> {
    type RawPlayer = Omit<Player, 'avatarUrl'> & { avatarPath?: string | null };
    const state = await this.rpc<Omit<LobbyState, 'players'> & { players: RawPlayer[] }>('get_lobby_state', {
      p_lobby: lobbyId,
    });
    return {
      ...state,
      players: state.players.map(({ avatarPath, ...p }) => ({ ...p, avatarUrl: this.avatarUrl(avatarPath) })),
    };
  }

  subscribeLobby(lobbyId: string, onChange: () => void): () => void {
    const channel = this.client.channel(lobbyChannelTopic(lobbyId));
    const filters: [string, string][] = [
      ['lobbies', `id=eq.${lobbyId}`],
      ['lobby_players', `lobby_id=eq.${lobbyId}`],
      ['holes', `lobby_id=eq.${lobbyId}`],
      ['scores', `lobby_id=eq.${lobbyId}`],
    ];
    for (const [table, filter] of filters) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter }, () => onChange());
    }
    channel.subscribe((status) => {
      // Catch anything missed while (re)connecting.
      if (status === 'SUBSCRIBED') onChange();
    });
    return () => {
      void this.client.removeChannel(channel);
    };
  }

  async updateSettings(lobbyId: string, settings: GameSettings) {
    await this.rpc('update_settings', { p_lobby: lobbyId, p_settings: settings });
  }

  async setRoute(lobbyId: string, holes: HoleInput[], alternates: Venue[]) {
    await this.rpc('set_route', { p_lobby: lobbyId, p_holes: holes, p_candidates: alternates });
  }

  async clearRoute(lobbyId: string) {
    await this.rpc('clear_route', { p_lobby: lobbyId });
  }

  async startGame(lobbyId: string) {
    await this.rpc('start_game', { p_lobby: lobbyId });
  }

  async submitScore(lobbyId: string, holeNumber: number, userId: string, input: ScoreInput) {
    await this.rpc('submit_score', {
      p_lobby: lobbyId,
      p_hole: holeNumber,
      p_user: userId,
      p_strokes: input.strokes,
      p_penalties: input.penalties,
      p_mulligan: input.mulligan,
      p_challenge_done: input.challengeDone,
    });
  }

  async advanceHole(lobbyId: string, fromHole: number) {
    await this.rpc('advance_hole', { p_lobby: lobbyId, p_from: fromHole });
  }

  async previousHole(lobbyId: string, fromHole: number) {
    await this.rpc('previous_hole', { p_lobby: lobbyId, p_from: fromHole });
  }

  rematch(lobbyId: string) {
    return this.rpc<string>('rematch', { p_lobby: lobbyId });
  }

  listHistory() {
    return this.rpc<HistoryItem[]>('list_history');
  }

  // ── Maps (server-side proxies) ───────────────────────────────
  async searchVenues(params: VenueSearch): Promise<Venue[]> {
    const data = await this.invoke<{ venues: Venue[] }>('places', { action: 'nearby', ...params });
    return data.venues;
  }

  async searchStartArea(query: string, near?: LatLng): Promise<StartArea[]> {
    const data = await this.invoke<{ areas: StartArea[] }>('places', { action: 'text', query, ...near });
    return data.areas;
  }

  async suggestStartAreas(input: string, sessionToken: string, near?: LatLng): Promise<PlaceSuggestion[]> {
    const data = await this.invoke<{ suggestions: PlaceSuggestion[] }>('places', {
      action: 'autocomplete',
      input,
      sessionToken,
      ...near,
    });
    return data.suggestions;
  }

  async locateSuggestion(suggestion: PlaceSuggestion, sessionToken: string): Promise<StartArea> {
    const { lat, lng } = await this.invoke<LatLng>('places', { action: 'locate', placeId: suggestion.placeId, sessionToken });
    return { lat, lng, label: suggestionLabel(suggestion) };
  }

  async walkingRoute(points: LatLng[]): Promise<RouteLeg[]> {
    const data = await this.invoke<{ legs: RouteLeg[] }>('walking-route', { points });
    return data.legs;
  }

  // ── Premium ───────────────────────────────────────────────────
  // Store billing runs through RevenueCat (billing.native.ts). After the store confirms, the
  // server re-reads the entitlement from RevenueCat and sets is_premium; the app never sets it.
  async purchasePremium(): Promise<Profile> {
    await billing.purchase(await this.userId());
    return this.syncPremium();
  }

  async restorePurchases(): Promise<Profile> {
    await billing.restore(await this.userId());
    return this.syncPremium();
  }

  private async syncPremium(): Promise<Profile> {
    await this.invoke('sync-premium', {});
    const profile = await this.getProfile();
    if (!profile) throw new BackendError('UNKNOWN');
    return profile;
  }

  async redeemPromo(code: string): Promise<Profile> {
    await this.invoke('redeem-premium', { code });
    const profile = await this.getProfile();
    if (!profile) throw new BackendError('UNKNOWN');
    return profile;
  }
}
