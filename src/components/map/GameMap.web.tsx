// react-native-maps is native-only. On web we render the schematic route view
// (same real coordinates and walking polylines, no map tiles).
import { MapFallback } from './MapFallback';
import type { GameMapProps } from './types';

export function GameMap(props: GameMapProps) {
  return <MapFallback {...props} />;
}
