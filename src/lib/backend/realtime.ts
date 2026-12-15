let channelSeq = 0;

/**
 * A unique realtime topic per subscription. supabase-js hands back the *existing* channel when a
 * topic is reused, so two screens watching the same lobby (lobby + route, say) would share one
 * already-subscribed channel: adding callbacks then throws, and the first screen to unmount would
 * tear the channel down for the other. postgres_changes filters don't depend on the topic name.
 */
export function lobbyChannelTopic(lobbyId: string): string {
  channelSeq += 1;
  return `lobby:${lobbyId}:${channelSeq}:${Math.random().toString(36).slice(2, 8)}`;
}
