export type Difficulty = 'easy' | 'medium' | 'hard';
export type LobbyStatus = 'waiting' | 'routing' | 'playing' | 'finished';
export type WalkRadius = 'compact' | 'standard' | 'explorer';
export type VenueMix = 'bars' | 'mixed' | 'alcohol_free';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface StartArea extends LatLng {
  label: string;
}

export interface GameOptions {
  /** Free: cap a hole's score so one bad hole doesn't ruin the round. */
  scoreCap: boolean;
  /** Premium: a challenge card on every hole. */
  challenges: boolean;
  /** Premium: one mulligan per player per game (−1 sip). */
  mulligans: boolean;
  /** Premium: hazard penalties (+1 each). */
  hazards: boolean;
  /** Premium: custom game name shown on the scoreboard and results. */
  gameName: string | null;
}

export interface GameSettings {
  holes: number;
  difficulty: Difficulty;
  start: StartArea | null;
  walkRadius: WalkRadius;
  venueMix: VenueMix;
  options: GameOptions;
}

/**
 * A venue as the database keeps it. Google Maps Platform terms allow storing only the place ID
 * (indefinitely) and its coordinates (at most 30 days — then the server deletes lat/lng, so very
 * old games may lack them). Names and other details are fetched live as VenueInfo.
 */
export interface Venue extends LatLng {
  placeId: string;
  /** 'google' = Google Places result. 'sample' = dev-mode sample data. */
  source: 'google' | 'sample';
}

/** Display details of a venue: fetched live, kept in memory only, never stored. */
export interface VenueInfo {
  name: string;
  address: string;
  primaryType: string | null;
  mapsUri: string | null;
}

/** A search result as the host sees it while planning (in memory only). */
export type VenueResult = Venue & VenueInfo;

export interface RouteLeg {
  /** Derived from the polyline (or straight line) by the app, never stored from Google. */
  distanceMeters: number;
  durationSeconds: number;
  /** Encoded polyline (Google format) = coordinates, kept at most 30 days. Null for an estimate. */
  polyline: string | null;
  /** 'google' = Routes API walking path. 'estimate' = straight-line estimate (dev mode). */
  source: 'google' | 'estimate';
}

export interface Hole {
  number: number;
  par: number;
  venue: Venue;
  challenge: string | null;
  /** Walking leg that arrives at this hole (from start or the previous hole). */
  leg: RouteLeg | null;
}

export interface Profile {
  id: string;
  displayName: string;
  avatarColor: string;
  /** Profile picture URL (public storage URL, or a data URI in dev mode). Null = initials. */
  avatarUrl: string | null;
  isPremium: boolean;
  email: string | null;
  isAnonymous: boolean;
}

export interface Player {
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
  isHost: boolean;
  joinedAt: string;
}

export interface Lobby {
  id: string;
  code: string;
  hostId: string;
  status: LobbyStatus;
  settings: GameSettings;
  currentHole: number;
  /** True when the host currently has Premium — unlocks Premium features for everyone in the lobby. */
  premium: boolean;
  candidates: Venue[];
  nextLobbyId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface Score {
  holeNumber: number;
  userId: string;
  strokes: number;
  penalties: number;
  mulligan: boolean;
  challengeDone: boolean | null;
  /** Who typed the score in; null if that account has since been deleted. */
  enteredBy: string | null;
  updatedAt: string;
}

export interface LobbyState {
  lobby: Lobby;
  players: Player[];
  holes: Hole[];
  scores: Score[];
}

export interface HistoryItem {
  lobbyId: string;
  code: string;
  gameName: string | null;
  finishedAt: string;
  holes: number;
  difficulty: Difficulty;
  playerCount: number;
  myToPar: number | null;
  myRank: number | null;
  winnerName: string | null;
}

export interface ScoreInput {
  strokes: number;
  penalties: number;
  mulligan: boolean;
  challengeDone: boolean | null;
}
