import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'dd-last-lobby';

/** Remembers the lobby you're in so you can jump back after closing the app. */
export const lastLobby = {
  get: () => AsyncStorage.getItem(KEY),
  set: (id: string) => AsyncStorage.setItem(KEY, id),
  clear: () => AsyncStorage.removeItem(KEY),
};
