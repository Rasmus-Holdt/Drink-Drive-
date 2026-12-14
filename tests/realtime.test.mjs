// Regression test for the "Plan route" crash: two screens subscribing to the same lobby at once.
// Uses the real realtime-js client (no server needed: callbacks are registered client-side).
import { RealtimeClient } from '@supabase/realtime-js';
import { register } from 'tsx/esm/api';
register();
const { lobbyChannelTopic } = await import('../src/lib/backend/realtime.ts');
let failures = 0;
const check = (cond, msg) => { console.log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) failures++; };
const client = new RealtimeClient('ws://127.0.0.1:9/realtime/v1', { params: { apikey: 'test' } });
const subscribe = (topic) => {
  const ch = client.channel(topic);
  for (const table of ['lobbies', 'lobby_players', 'holes', 'scores'])
    ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: 'lobby_id=eq.L1' }, () => {});
  ch.subscribe();
  return ch;
};
// The old behaviour, to prove the test exercises the real failure.
subscribe('lobby:L0');
let threw = false; try { subscribe('lobby:L0'); } catch { threw = true; }
check(threw, 'a shared topic reproduces the crash');
// lobby → route → settings → back: every screen gets its own channel.
const lobby = subscribe(lobbyChannelTopic('L1'));
let route, settings;
try { route = subscribe(lobbyChannelTopic('L1')); settings = subscribe(lobbyChannelTopic('L1')); check(true, 'three screens can watch the same lobby'); }
catch (e) { check(false, `subscribing twice threw: ${e.message}`); }
await client.removeChannel(route);
await client.removeChannel(settings);
check(client.getChannels().includes(lobby), 'leaving route/settings keeps the lobby screen subscribed');
try { route = subscribe(lobbyChannelTopic('L1')); check(true, 'returning to route subscribes again'); }
catch (e) { check(false, `re-entering route threw: ${e.message}`); }
client.disconnect();
if (failures) { console.log(`${failures} realtime checks failed`); process.exit(1); }
console.log('all realtime checks passed');
process.exit(0);
