/**
 * DEV MODE backend — used only when Supabase credentials are missing.
 *
 * Mirrors the server rules in supabase/migrations so the full game can be exercised without a
 * backend. Data lives on this device. On web, every browser tab is a separate player and tabs
 * sync instantly through BroadcastChannel, so multiplayer can be tested with two tabs.
 *
 * Venues here are generated SAMPLE DATA (source: 'sample') and walking legs are straight-line
 * ESTIMATES (source: 'estimate'). The UI labels both — they are never presented as Google data.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { DEFAULT_SETTINGS, DEFAULT_VENUE_MIX, DIFFICULTY_INFO, maxPlayers, sanitizeSettings } from '../game/rules';
import { estimateLeg, haversine } from '../game/route';
import { hashString, mulberry32 } from '../game/random';
import type {
  GameSettings,
  HistoryItem,
  Hole,
  LatLng,
  LobbyState,
  LobbyStatus,
  PlaceSuggestion,
  Profile,
  RouteLeg,
  Score,
  ScoreInput,
  StartArea,
  Venue,
} from '../types';
import { computeStandings } from '../game/scoring';
import { BackendError, lobbyFullError, type Backend, type HoleInput, type VenueSearch } from './types';

const DB_KEY = 'dd-dev-db-v1';
const SESSION_KEY = 'dd-dev-session-v1';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const DEV_PROMO_CODE = 'DEVPREMIUM';
/** Dev mode sends no email: this is the one-time code for every sign-in / confirmation. */
export const DEV_EMAIL_CODE = '123456';

interface DevProfile {
  id: string;
  displayName: string;
  avatarColor: string;
  /** Data URI of the profile picture (dev mode keeps it on the device). */
  avatarUrl?: string | null;
  isPremium: boolean;
  /** Set once a guest confirms an email (dev-mode simulation of Supabase Auth). */
  email?: string | null;
}

interface DevLobby {
  id: string;
  code: string;
  hostId: string;
  status: LobbyStatus;
  settings: GameSettings;
  currentHole: number;
  candidates: Venue[];
  nextLobbyId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

interface DevDb {
  profiles: Record<string, DevProfile>;
  lobbies: Record<string, DevLobby>;
  players: { lobbyId: string; userId: string; joinedAt: string }[];
  bans?: { lobbyId: string; userId: string }[];
  holes: Record<string, Hole[]>;
  scores: (Score & { lobbyId: string })[];
}

const emptyDb = (): DevDb => ({ profiles: {}, lobbies: {}, players: [], holes: {}, scores: [] });

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const now = () => new Date().toISOString();
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

// ── Storage ────────────────────────────────────────────────────
let memoryDb: DevDb | null = null;

async function loadDb(): Promise<DevDb> {
  if (isWeb) {
    const raw = window.localStorage.getItem(DB_KEY);
    return raw ? (JSON.parse(raw) as DevDb) : emptyDb();
  }
  if (!memoryDb) {
    const raw = await AsyncStorage.getItem(DB_KEY);
    memoryDb = raw ? (JSON.parse(raw) as DevDb) : emptyDb();
  }
  return memoryDb;
}

async function saveDb(db: DevDb) {
  if (isWeb) window.localStorage.setItem(DB_KEY, JSON.stringify(db));
  else {
    memoryDb = db;
    await AsyncStorage.setItem(DB_KEY, JSON.stringify(db));
  }
}

async function getSessionUser(): Promise<string | null> {
  if (isWeb) return window.sessionStorage.getItem(SESSION_KEY);
  return AsyncStorage.getItem(SESSION_KEY);
}

async function setSessionUser(id: string | null) {
  if (isWeb) {
    if (id) window.sessionStorage.setItem(SESSION_KEY, id);
    else window.sessionStorage.removeItem(SESSION_KEY);
  } else if (id) await AsyncStorage.setItem(SESSION_KEY, id);
  else await AsyncStorage.removeItem(SESSION_KEY);
}

// ── Sample geography (dev only) ────────────────────────────────
const SAMPLE_AREAS: StartArea[] = [
  { label: 'Copenhagen · Nyhavn (sample area)', lat: 55.6798, lng: 12.5912 },
  { label: 'Aarhus · Latinerkvarteret (sample area)', lat: 56.1588, lng: 10.2108 },
  { label: 'London · Soho (sample area)', lat: 51.5136, lng: -0.1365 },
  { label: 'Berlin · Kreuzberg (sample area)', lat: 52.4986, lng: 13.4033 },
  { label: 'New York · East Village (sample area)', lat: 40.7265, lng: -73.9815 },
  { label: 'Dublin · Temple Bar (sample area)', lat: 53.3455, lng: -6.2643 },
];

const NAME_A = ['Copper', 'Lantern', 'Velvet', 'Harbour', 'Neon', 'Oak', 'Fox', 'Golden', 'Iron', 'Lime', 'Salt', 'Night'];
const NAME_B = ['Tap', 'Room', 'Social', 'Corner', 'House', 'Club', 'Den', 'Yard', 'Hall', 'Lounge', 'Cellar', 'Kitchen'];
const TYPES: Record<string, string[]> = {
  bars: ['bar', 'pub', 'wine_bar'],
  mixed: ['bar', 'pub', 'cafe', 'coffee_shop'],
  alcohol_free: ['cafe', 'coffee_shop', 'tea_house'],
};

function sampleVenues(params: VenueSearch): Venue[] {
  const rand = mulberry32(hashString(`${params.lat.toFixed(3)}:${params.lng.toFixed(3)}:${params.mix}`));
  const types = TYPES[params.mix] ?? TYPES[DEFAULT_VENUE_MIX];
  const out: Venue[] = [];
  for (let i = 0; i < 26; i++) {
    const dist = params.radius * Math.sqrt(rand()) * 0.95;
    const angle = rand() * Math.PI * 2;
    const lat = params.lat + (dist * Math.cos(angle)) / 111320;
    const lng = params.lng + (dist * Math.sin(angle)) / (111320 * Math.cos((params.lat * Math.PI) / 180));
    const rating = Math.round((3.2 + rand() * 1.7) * 10) / 10;
    if (params.minRating && rating < params.minRating) continue;
    const name = `${NAME_A[Math.floor(rand() * NAME_A.length)]} ${NAME_B[Math.floor(rand() * NAME_B.length)]}`;
    out.push({
      placeId: `sample-${hashString(`${lat}${lng}${i}`).toString(36)}`,
      name,
      address: 'Sample venue — not a real place',
      lat,
      lng,
      rating,
      ratingCount: Math.floor(20 + rand() * 900),
      primaryType: types[Math.floor(rand() * types.length)],
      mapsUri: null,
      source: 'sample',
    });
  }
  return out;
}

// ── Backend ────────────────────────────────────────────────────
type Listener = () => void;

/** Longest-standing first; ties (same instant) by user id, as in the database. */
const byJoinOrder = (a: { joinedAt: string; userId: string }, b: { joinedAt: string; userId: string }) =>
  a.joinedAt.localeCompare(b.joinedAt) || a.userId.localeCompare(b.userId);

export class DevBackend implements Backend {
  readonly mode = 'dev' as const;
  private channel: BroadcastChannel | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private authListeners = new Set<Listener>();

  constructor() {
    if (isWeb && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('dd-dev');
      this.channel.onmessage = (e: MessageEvent<{ lobbyId: string }>) => this.notifyLocal(e.data.lobbyId);
    }
  }

  private notifyLocal(lobbyId: string) {
    this.listeners.get(lobbyId)?.forEach((l) => l());
  }

  private emit(lobbyId: string) {
    // Simulate a short network hop so the UI behaves like it does against the real backend.
    setTimeout(() => this.notifyLocal(lobbyId), 30);
    this.channel?.postMessage({ lobbyId });
  }

  private async me(): Promise<string> {
    const id = await getSessionUser();
    if (!id) throw new BackendError('UNKNOWN', 'Not signed in');
    return id;
  }

  private queue: Promise<unknown> = Promise.resolve();

  /** One at a time, like the row locks in the database, so two quick taps can't both read old state. */
  private tx<T>(fn: (db: DevDb, uid: string) => T | Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const uid = await this.me();
      const db = await loadDb();
      const result = await fn(db, uid);
      await saveDb(db);
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  private requireHost(db: DevDb, lobbyId: string, uid: string): DevLobby {
    const l = db.lobbies[lobbyId];
    if (!l) throw new BackendError('LOBBY_NOT_FOUND');
    if (l.hostId !== uid) throw new BackendError('NOT_HOST');
    return l;
  }

  private isMember(db: DevDb, lobbyId: string, uid: string) {
    return db.players.some((p) => p.lobbyId === lobbyId && p.userId === uid);
  }

  private premium(db: DevDb, lobbyId: string) {
    const l = db.lobbies[lobbyId];
    return Boolean(l && db.profiles[l.hostId]?.isPremium);
  }

  private newCode(db: DevDb) {
    const existing = new Set(Object.values(db.lobbies).map((l) => l.code));
    for (;;) {
      let code = '';
      for (let i = 0; i < 6; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      if (!existing.has(code)) return code;
    }
  }

  // ── Auth & profile ──
  async getProfile(): Promise<Profile | null> {
    const id = await getSessionUser();
    if (!id) return null;
    const db = await loadDb();
    const p = db.profiles[id];
    if (!p) return null;
    return { ...p, avatarUrl: p.avatarUrl ?? null, email: p.email ?? null, isAnonymous: !p.email };
  }

  async signIn(displayName: string, avatarColor: string): Promise<Profile> {
    // Like the real backend: an existing session is reused, never replaced by a second guest.
    const existing = await getSessionUser();
    if (existing && (await loadDb()).profiles[existing]) return this.updateProfile({ displayName, avatarColor });
    const db = await loadDb();
    const id = uuid();
    db.profiles[id] = { id, displayName: displayName.trim().slice(0, 24), avatarColor, isPremium: false };
    await saveDb(db);
    await setSessionUser(id);
    this.authListeners.forEach((l) => l());
    return (await this.getProfile())!;
  }

  async updateProfile(patch: { displayName?: string; avatarColor?: string }): Promise<Profile> {
    await this.tx((db, uid) => {
      const p = db.profiles[uid];
      if (patch.displayName !== undefined) p.displayName = patch.displayName.trim().slice(0, 24);
      if (patch.avatarColor !== undefined) p.avatarColor = patch.avatarColor;
      db.players.filter((x) => x.userId === uid).forEach((x) => this.emit(x.lobbyId));
    });
    return (await this.getProfile())!;
  }

  async setAvatar(jpegBase64: string): Promise<Profile> {
    // Same size limit as the avatars bucket (512 KB).
    if (jpegBase64.length * 0.75 > 512 * 1024) throw new BackendError('IMAGE_TOO_LARGE');
    await this.tx((db, uid) => {
      db.profiles[uid].avatarUrl = `data:image/jpeg;base64,${jpegBase64}`;
      db.players.filter((x) => x.userId === uid).forEach((x) => this.emit(x.lobbyId));
    });
    return (await this.getProfile())!;
  }

  async removeAvatar(): Promise<Profile> {
    await this.tx((db, uid) => {
      db.profiles[uid].avatarUrl = null;
      db.players.filter((x) => x.userId === uid).forEach((x) => this.emit(x.lobbyId));
    });
    return (await this.getProfile())!;
  }

  // Email sign-in is simulated on this device: no email is sent and the code is DEV_EMAIL_CODE.
  private static normalizeEmail(email: string) {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) throw new BackendError('INVALID_EMAIL');
    return e;
  }

  private static checkCode(code: string) {
    if (code.trim() !== DEV_EMAIL_CODE) throw new BackendError('INVALID_OTP');
  }

  async linkEmail(email: string): Promise<void> {
    const e = DevBackend.normalizeEmail(email);
    const db = await loadDb();
    const uid = await getSessionUser();
    if (Object.values(db.profiles).some((p) => p.email === e && p.id !== uid)) throw new BackendError('EMAIL_IN_USE');
  }

  async confirmLinkEmail(email: string, code: string): Promise<Profile> {
    const e = DevBackend.normalizeEmail(email);
    DevBackend.checkCode(code);
    await this.tx((db, uid) => {
      if (Object.values(db.profiles).some((p) => p.email === e && p.id !== uid)) throw new BackendError('EMAIL_IN_USE');
      db.profiles[uid].email = e;
    });
    return (await this.getProfile())!;
  }

  async sendLoginCode(email: string): Promise<void> {
    const e = DevBackend.normalizeEmail(email);
    const db = await loadDb();
    if (!Object.values(db.profiles).some((p) => p.email === e)) throw new BackendError('NO_ACCOUNT');
  }

  async verifyLoginCode(email: string, code: string): Promise<Profile> {
    const e = DevBackend.normalizeEmail(email);
    DevBackend.checkCode(code);
    const db = await loadDb();
    const p = Object.values(db.profiles).find((x) => x.email === e);
    if (!p) throw new BackendError('NO_ACCOUNT');
    await setSessionUser(p.id);
    this.authListeners.forEach((l) => l());
    return (await this.getProfile())!;
  }

  async signOut(): Promise<void> {
    await setSessionUser(null);
    this.authListeners.forEach((l) => l());
  }

  async deleteAccount(): Promise<void> {
    // Mirrors the server: hosted lobbies go to the longest-standing other player (or are deleted
    // if nobody else is in them); the player's own rows go; scores they typed for others stay.
    await this.tx((db, uid) => {
      for (const l of Object.values(db.lobbies).filter((x) => x.hostId === uid)) {
        const successor = db.players
          .filter((p) => p.lobbyId === l.id && p.userId !== uid)
          .sort(byJoinOrder)[0];
        if (!successor) {
          delete db.lobbies[l.id];
          delete db.holes[l.id];
          db.players = db.players.filter((p) => p.lobbyId !== l.id);
          db.scores = db.scores.filter((s) => s.lobbyId !== l.id);
          db.bans = (db.bans ?? []).filter((b) => b.lobbyId !== l.id);
        } else {
          l.hostId = successor.userId;
          if (l.status === 'waiting' || l.status === 'routing') l.settings = sanitizeSettings(l.settings, this.premium(db, l.id));
        }
        this.emit(l.id);
      }
      for (const p of db.players.filter((x) => x.userId === uid)) this.emit(p.lobbyId);
      db.players = db.players.filter((p) => p.userId !== uid);
      db.scores = db.scores.filter((s) => s.userId !== uid).map((s) => (s.enteredBy === uid ? { ...s, enteredBy: null } : s));
      db.bans = (db.bans ?? []).filter((b) => b.userId !== uid);
      delete db.profiles[uid];
    });
    await this.signOut();
  }

  onAuthChange(cb: Listener): () => void {
    this.authListeners.add(cb);
    return () => this.authListeners.delete(cb);
  }

  // ── Lobby ──
  async createLobby(): Promise<string> {
    const id = await this.tx((db, uid) => {
      const lobby: DevLobby = {
        id: uuid(),
        code: this.newCode(db),
        hostId: uid,
        status: 'waiting',
        settings: clone(DEFAULT_SETTINGS),
        currentHole: 0,
        candidates: [],
        nextLobbyId: null,
        createdAt: now(),
        startedAt: null,
        finishedAt: null,
      };
      db.lobbies[lobby.id] = lobby;
      db.players.push({ lobbyId: lobby.id, userId: uid, joinedAt: now() });
      return lobby.id;
    });
    return id;
  }

  async joinLobby(rawCode: string): Promise<string> {
    const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new BackendError('INVALID_CODE');
    return this.tx((db, uid) => {
      const l = Object.values(db.lobbies).find((x) => x.code === code);
      if (!l) throw new BackendError('LOBBY_NOT_FOUND');
      if (this.isMember(db, l.id, uid)) return l.id;
      if (db.bans?.some((b) => b.lobbyId === l.id && b.userId === uid)) throw new BackendError('BANNED');
      if (l.status === 'finished') throw new BackendError('GAME_FINISHED');
      if (l.status === 'playing') throw new BackendError('GAME_IN_PROGRESS');
      const premium = this.premium(db, l.id);
      if (db.players.filter((p) => p.lobbyId === l.id).length >= maxPlayers(premium)) throw lobbyFullError(premium);
      db.players.push({ lobbyId: l.id, userId: uid, joinedAt: now() });
      this.emit(l.id);
      return l.id;
    });
  }

  async leaveLobby(lobbyId: string): Promise<void> {
    await this.tx((db, uid) => {
      const l = db.lobbies[lobbyId];
      if (!l) return;
      db.players = db.players.filter((p) => !(p.lobbyId === lobbyId && p.userId === uid));
      if (l.hostId === uid) {
        const successor = db.players
          .filter((p) => p.lobbyId === lobbyId)
          .sort(byJoinOrder)[0];
        if (!successor) delete db.lobbies[lobbyId];
        else {
          l.hostId = successor.userId;
          l.settings = sanitizeSettings(l.settings, Boolean(db.profiles[successor.userId]?.isPremium));
        }
      }
      this.emit(lobbyId);
    });
  }

  async kickPlayer(lobbyId: string, userId: string): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (userId === l.hostId) throw new BackendError('INVALID_STATE');
      db.players = db.players.filter((p) => !(p.lobbyId === lobbyId && p.userId === userId));
      db.bans = [...(db.bans ?? []).filter((b) => !(b.lobbyId === lobbyId && b.userId === userId)), { lobbyId, userId }];
      this.emit(lobbyId);
    });
  }

  async getLobbyState(lobbyId: string): Promise<LobbyState> {
    const uid = await this.me();
    const db = await loadDb();
    const l = db.lobbies[lobbyId];
    if (!l) throw new BackendError('LOBBY_NOT_FOUND');
    if (!this.isMember(db, lobbyId, uid)) throw new BackendError('NOT_MEMBER');
    return clone({
      lobby: { ...l, premium: this.premium(db, lobbyId) },
      players: db.players
        .filter((p) => p.lobbyId === lobbyId)
        .sort(byJoinOrder)
        .map((p) => {
          const prof = db.profiles[p.userId];
          return {
            userId: p.userId,
            displayName: prof?.displayName ?? 'Player',
            avatarColor: prof?.avatarColor ?? '#C6FF3D',
            avatarUrl: prof?.avatarUrl ?? null,
            isHost: p.userId === l.hostId,
            joinedAt: p.joinedAt,
          };
        }),
      holes: db.holes[lobbyId] ?? [],
      scores: db.scores.filter((s) => s.lobbyId === lobbyId).map(({ lobbyId: _, ...s }) => s),
    });
  }

  subscribeLobby(lobbyId: string, onChange: Listener): () => void {
    let set = this.listeners.get(lobbyId);
    if (!set) this.listeners.set(lobbyId, (set = new Set()));
    set.add(onChange);
    return () => set!.delete(onChange);
  }

  async updateSettings(lobbyId: string, settings: GameSettings): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (l.status !== 'waiting' && l.status !== 'routing') throw new BackendError('INVALID_STATE');
      const clean = sanitizeSettings(settings, this.premium(db, lobbyId));
      const courseKeys = ['holes', 'difficulty', 'start', 'walkRadius', 'venueMix', 'minRating'] as const;
      const courseChanged =
        courseKeys.some((k) => JSON.stringify(clean[k]) !== JSON.stringify(l.settings[k])) ||
        clean.options.challenges !== l.settings.options.challenges;
      l.settings = clean;
      if (l.status === 'routing' && courseChanged) {
        l.status = 'waiting';
        l.candidates = [];
        delete db.holes[lobbyId];
      }
      this.emit(lobbyId);
    });
  }

  async setRoute(lobbyId: string, holes: HoleInput[], alternates: Venue[]): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (l.status !== 'waiting' && l.status !== 'routing') throw new BackendError('INVALID_STATE');
      if (holes.length !== l.settings.holes) throw new BackendError('ROUTE_INCOMPLETE');
      const [min, max] = DIFFICULTY_INFO[l.settings.difficulty].parRange;
      for (const h of holes) {
        if (h.par < min || h.par > max || h.number < 1 || h.number > l.settings.holes) {
          throw new BackendError('INVALID_STATE');
        }
      }
      db.holes[lobbyId] = holes.map((h) => ({
        ...clone(h),
        challenge: l.settings.options.challenges ? h.challenge : null,
      }));
      l.status = 'routing';
      l.candidates = clone(alternates);
      this.emit(lobbyId);
    });
  }

  async clearRoute(lobbyId: string): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (l.status !== 'waiting' && l.status !== 'routing') throw new BackendError('INVALID_STATE');
      delete db.holes[lobbyId];
      l.status = 'waiting';
      l.candidates = [];
      this.emit(lobbyId);
    });
  }

  async startGame(lobbyId: string): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (l.status !== 'routing' || (db.holes[lobbyId]?.length ?? 0) !== l.settings.holes) {
        throw new BackendError('ROUTE_INCOMPLETE');
      }
      l.status = 'playing';
      l.currentHole = 1;
      l.startedAt = now();
      l.settings = sanitizeSettings(l.settings, this.premium(db, lobbyId));
      this.emit(lobbyId);
    });
  }

  async submitScore(lobbyId: string, holeNumber: number, userId: string, input: ScoreInput): Promise<void> {
    await this.tx((db, uid) => {
      const l = db.lobbies[lobbyId];
      if (!l) throw new BackendError('LOBBY_NOT_FOUND');
      if (!this.isMember(db, lobbyId, uid)) throw new BackendError('NOT_MEMBER');
      if (userId !== uid && l.hostId !== uid) throw new BackendError('NOT_HOST');
      if (!this.isMember(db, lobbyId, userId)) throw new BackendError('NOT_MEMBER');
      if (l.status !== 'playing' || holeNumber < 1 || holeNumber > l.currentHole) {
        throw new BackendError('INVALID_STATE');
      }
      if (!Number.isInteger(input.strokes) || input.strokes < 1 || input.strokes > 20) {
        throw new BackendError('INVALID_STATE', 'Score must be between 1 and 20.');
      }
      const o = l.settings.options;
      const mulligan = o.mulligans && input.mulligan;
      if (
        mulligan &&
        db.scores.some((s) => s.lobbyId === lobbyId && s.userId === userId && s.mulligan && s.holeNumber !== holeNumber)
      ) {
        throw new BackendError('INVALID_STATE', 'Mulligan already used this game.');
      }
      const row: Score & { lobbyId: string } = {
        lobbyId,
        holeNumber,
        userId,
        strokes: input.strokes,
        penalties: o.hazards ? Math.max(0, Math.min(10, input.penalties)) : 0,
        mulligan,
        challengeDone: o.challenges ? input.challengeDone : null,
        enteredBy: uid,
        updatedAt: now(),
      };
      db.scores = db.scores.filter(
        (s) => !(s.lobbyId === lobbyId && s.holeNumber === holeNumber && s.userId === userId),
      );
      db.scores.push(row);
      this.emit(lobbyId);
    });
  }

  async advanceHole(lobbyId: string, fromHole: number): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      // Same as advance_hole(): a repeated or outdated tap does nothing.
      if (l.status === 'finished') return;
      if (l.status !== 'playing') throw new BackendError('INVALID_STATE');
      if (l.currentHole !== fromHole) return;
      if (l.currentHole >= l.settings.holes) {
        l.status = 'finished';
        l.finishedAt = now();
      } else l.currentHole += 1;
      this.emit(lobbyId);
    });
  }

  async previousHole(lobbyId: string, fromHole: number): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (l.status !== 'playing') throw new BackendError('INVALID_STATE');
      if (l.currentHole !== fromHole || l.currentHole <= 1) return;
      l.currentHole -= 1;
      this.emit(lobbyId);
    });
  }

  async rematch(lobbyId: string): Promise<string> {
    return this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (l.status !== 'finished') throw new BackendError('INVALID_STATE');
      if (l.nextLobbyId) return l.nextLobbyId;
      const id = uuid();
      db.lobbies[id] = {
        id,
        code: this.newCode(db),
        hostId: uid,
        status: 'waiting',
        settings: sanitizeSettings(l.settings, this.premium(db, lobbyId)),
        currentHole: 0,
        candidates: [],
        nextLobbyId: null,
        createdAt: now(),
        startedAt: null,
        finishedAt: null,
      };
      // Keep the old game's order (it decides who hosts next), like rematch() in the database.
      const base = Date.now();
      db.players
        .filter((x) => x.lobbyId === lobbyId)
        .sort(byJoinOrder)
        .forEach((p, i) => db.players.push({ lobbyId: id, userId: p.userId, joinedAt: new Date(base + i).toISOString() }));
      l.nextLobbyId = id;
      this.emit(lobbyId);
      return id;
    });
  }

  async listHistory(): Promise<HistoryItem[]> {
    const uid = await this.me();
    const db = await loadDb();
    const mine = Object.values(db.lobbies)
      .filter((l) => l.status === 'finished' && this.isMember(db, l.id, uid))
      .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''));
    const items: HistoryItem[] = [];
    for (const l of mine) {
      const state = await this.getLobbyState(l.id);
      const standings = computeStandings(state.players, state.holes, state.scores, state.lobby.settings, { fillMissing: true });
      const me = standings.find((s) => s.player.userId === uid);
      items.push({
        lobbyId: l.id,
        code: l.code,
        gameName: l.settings.options.gameName,
        finishedAt: l.finishedAt!,
        holes: l.settings.holes,
        difficulty: l.settings.difficulty,
        playerCount: state.players.length,
        myToPar: me && me.thru > 0 ? me.toPar : null,
        myRank: me?.rank ?? null,
        winnerName: standings[0]?.player.displayName ?? null,
      });
    }
    return items;
  }

  // ── Maps (sample data) ──
  async searchVenues(params: VenueSearch): Promise<Venue[]> {
    await new Promise((r) => setTimeout(r, 350));
    return sampleVenues(params);
  }

  async searchStartArea(query: string, near?: LatLng): Promise<StartArea[]> {
    const q = query.trim().toLowerCase();
    const matches = SAMPLE_AREAS.filter((a) => a.label.toLowerCase().includes(q));
    const list = matches.length ? matches : SAMPLE_AREAS;
    return near ? [...list].sort((a, b) => haversine(near, a) - haversine(near, b)) : list;
  }

  async suggestStartAreas(input: string, _sessionToken: string, near?: LatLng): Promise<PlaceSuggestion[]> {
    await new Promise((r) => setTimeout(r, 120));
    const q = input.trim().toLowerCase();
    const list = SAMPLE_AREAS.map((a, i) => ({ a, i })).filter(({ a }) => a.label.toLowerCase().includes(q));
    if (near) list.sort((x, y) => haversine(near, x.a) - haversine(near, y.a));
    return list.map(({ a, i }) => {
      const [main, rest] = a.label.split(' · ');
      return { placeId: `sample-area-${i}`, mainText: main, secondaryText: rest ?? '' };
    });
  }

  async locateSuggestion(suggestion: PlaceSuggestion): Promise<StartArea> {
    const area = SAMPLE_AREAS[Number(suggestion.placeId.replace('sample-area-', ''))];
    if (!area) throw new BackendError('MAPS_UNAVAILABLE');
    return area;
  }

  async walkingRoute(points: LatLng[]): Promise<RouteLeg[]> {
    return points.slice(1).map((p, i) => estimateLeg(points[i], p));
  }

  // ── Premium (simulated) ──
  async purchasePremium(): Promise<Profile> {
    await this.tx((db, uid) => {
      db.profiles[uid].isPremium = true;
      db.players.filter((p) => p.userId === uid).forEach((p) => this.emit(p.lobbyId));
    });
    return (await this.getProfile())!;
  }

  async restorePurchases(): Promise<Profile> {
    // Nothing to restore from a store in dev mode; report the current state.
    return (await this.getProfile())!;
  }

  async redeemPromo(code: string): Promise<Profile> {
    if (code.trim().toUpperCase() !== DEV_PROMO_CODE) throw new BackendError('INVALID_PROMO');
    return this.purchasePremium();
  }

  /** Dev-only helper: adds a named test player so a single device can run a full game. */
  async addTestPlayer(lobbyId: string): Promise<void> {
    await this.tx((db, uid) => {
      const l = this.requireHost(db, lobbyId, uid);
      if (l.status === 'playing' || l.status === 'finished') throw new BackendError('INVALID_STATE');
      const count = db.players.filter((p) => p.lobbyId === lobbyId).length;
      const premium = this.premium(db, lobbyId);
      if (count >= maxPlayers(premium)) throw lobbyFullError(premium);
      const id = uuid();
      const names = ['Test Ada', 'Test Bo', 'Test Cy', 'Test Dee', 'Test Eli', 'Test Fin'];
      const colors = ['#5AC8FA', '#FF7AB6', '#FFB547', '#9C8CFF', '#4DE0B5', '#FF6B5A'];
      db.profiles[id] = {
        id,
        displayName: names[count % names.length],
        avatarColor: colors[count % colors.length],
        isPremium: false,
      };
      db.players.push({ lobbyId, userId: id, joinedAt: now() });
      this.emit(lobbyId);
    });
  }
}
