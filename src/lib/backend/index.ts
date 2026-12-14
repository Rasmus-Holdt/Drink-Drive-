import { config } from '../config';
import { DevBackend } from './dev';
import { SupabaseBackend } from './supabase';
import type { Backend } from './types';

export const backend: Backend = config.devMode ? new DevBackend() : new SupabaseBackend();

export function isDevBackend(b: Backend): b is DevBackend {
  return b.mode === 'dev';
}

export * from './types';
