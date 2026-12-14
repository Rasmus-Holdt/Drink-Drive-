// Runs the Supabase migration in an in-process Postgres (PGlite) with a stubbed auth schema and
// exercises every RPC + RLS path as different users. Run: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'fs';
const db = new PGlite();
const q = (s, p) => db.query(s, p);
let failures = 0;
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create publication supabase_realtime;
grant usage on schema public to authenticated;
-- Supabase grants table privileges to the API roles when a table is created; the migrations then
-- narrow them. Simulate that here (before the migrations) so column-level revokes are exercised.
alter default privileges in schema public grant select, delete on tables to anon, authenticated;
-- Minimal stand-in for Supabase Storage (buckets, objects, foldername()).
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
`);
const migrationsDir = new URL('../supabase/migrations/', import.meta.url);
for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
  try { await db.exec(readFileSync(new URL(file, migrationsDir), 'utf8')); }
  catch (e) { console.log(`MIGRATION ERROR in ${file}:`, e.message, e.where ?? '', e.position ?? ''); process.exit(1); }
}
const A='11111111-1111-1111-1111-111111111111', B='22222222-2222-2222-2222-222222222222', C='33333333-3333-3333-3333-333333333333', D='44444444-4444-4444-4444-444444444444';
for (const [id,n] of [[A,'Alice'],[B,'Bob'],[C,'Cleo'],[D,'Dan']]) await q(`insert into auth.users values ($1, $2)`, [id, {display_name:n, avatar_color:'#5AC8FA'}]);
const check = (cond, msg) => { console.log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) failures++; };
async function as(uid, sql, params) {
  await db.exec(`set test.uid = '${uid}'; set role authenticated;`);
  try { return (await q(sql, params)).rows; } finally { await db.exec('reset role'); }
}
async function expectErr(uid, sql, params, code) {
  try { await as(uid, sql, params); console.log('FAIL expected', code); failures++; } catch (e) { if (e.message.includes(code)) console.log(`ok error ${code}`); else { console.log(`FAIL got ${e.message}`); failures++; } }
}
const lobby = (await as(A, 'select create_lobby() as id'))[0].id;
const code = (await q('select code from lobbies where id=$1',[lobby])).rows[0].code;
console.log('lobby', lobby, code);
await expectErr(B, 'select join_lobby($1)', ['ABC'], 'INVALID_CODE');
await expectErr(B, 'select join_lobby($1)', ['ZZZZZZ'], 'LOBBY_NOT_FOUND');
await as(B, 'select join_lobby($1)', [code.toLowerCase()]);
await as(C, 'select join_lobby($1)', [code]);
console.log('B sees lobby rows:', (await as(B, 'select count(*) from lobbies'))[0].count);
await expectErr(B, 'select kick_player($1,$2)', [lobby, C], 'NOT_HOST');
await as(A, 'select kick_player($1,$2)', [lobby, C]);
await expectErr(C, 'select get_lobby_state($1)', [lobby], 'NOT_MEMBER');
console.log('C sees lobby rows after kick:', (await as(C, 'select count(*) from lobbies'))[0].count);
await expectErr(C, 'select join_lobby($1)', [code], 'BANNED');
check(Number((await as(C, 'select count(*) c from lobby_bans'))[0].c) === 0, 'bans are invisible to clients (RLS, no policies)');
// direct write attempts
await expectErr(B, 'update profiles set is_premium = true where id = $1', [B], 'permission denied');
// settings: non-premium strips options & caps holes
await as(A, 'select update_settings($1,$2)', [lobby, {holes:12, difficulty:'easy', start:{lat:55.67,lng:12.57,label:'Nyhavn'}, walkRadius:'compact', venueMix:'bars', minRating:4, options:{scoreCap:true, challenges:true, mulligans:true, hazards:true, gameName:'X'}}]);
console.log('settings (free):', JSON.stringify((await q('select settings from lobbies where id=$1',[lobby])).rows[0].settings));
await q('update profiles set is_premium = true where id=$1',[A]);
await as(A, 'select update_settings($1,$2)', [lobby, {holes:4, difficulty:'easy', start:{lat:55.67,lng:12.57,label:'Nyhavn'}, walkRadius:'compact', venueMix:'bars', minRating:4, options:{scoreCap:true, challenges:true, mulligans:true, hazards:true, gameName:'Stag do'}}]);
console.log('settings (premium):', JSON.stringify((await q('select settings from lobbies where id=$1',[lobby])).rows[0].settings.options));
await expectErr(A, 'select start_game($1)', [lobby], 'ROUTE_INCOMPLETE');
const venue = n => ({placeId:'p'+n, name:'V'+n, lat:55.67, lng:12.57, address:'a', rating:4.5, ratingCount:10, primaryType:'bar', mapsUri:null, source:'google'});
// Easy = most sips per drink: par 2 is a Hard par and is rejected on an Easy course.
await expectErr(A, 'select set_route($1,$2,$3)', [lobby, JSON.stringify([1,2,3,4].map(n=>({number:n, par:2, venue:venue(n), challenge:'c', leg:null}))), '[]'], 'INVALID_STATE');
await as(A, 'select set_route($1,$2,$3)', [lobby, JSON.stringify([1,2,3,4].map(n=>({number:n, par:n%2?4:5, venue:venue(n), challenge:'c', leg:null}))), JSON.stringify([venue(9)])]);
await expectErr(B, 'select submit_score($1,1,$2,3,0,false,null)', [lobby, B], 'INVALID_STATE');
await as(A, 'select start_game($1)', [lobby]);
await expectErr(D, 'select join_lobby($1)', [code], 'GAME_IN_PROGRESS');
await as(B, 'select submit_score($1,1,$2,3,1,true,true)', [lobby, B]);
await expectErr(B, 'select submit_score($1,1,$2,3,0,false,null)', [lobby, A], 'NOT_HOST');
await as(A, 'select submit_score($1,1,$2,2,0,false,false)', [lobby, A]);
await as(A, 'select submit_score($1,1,$2,4,0,true,true)', [lobby, B]); // host edits B, mulligan same hole ok
await expectErr(B, 'select submit_score($1,2,$2,3,0,false,null)', [lobby, B], 'INVALID_STATE');
for (let i=0;i<4;i++) await as(A, 'select advance_hole($1)', [lobby]);
await expectErr(B, 'select submit_score($1,2,$2,3,0,true,null)', [lobby, B], 'INVALID_STATE');
const st = (await as(B, 'select get_lobby_state($1) s', [lobby]))[0].s;
console.log('status', st.lobby.status, 'premium', st.lobby.premium, 'players', st.players.map(p=>p.displayName), 'scores', JSON.stringify(st.scores.map(s=>[s.userId.slice(0,1), s.strokes, s.penalties, s.mulligan, s.challengeDone])));
const hist = await as(B, 'select list_history() h').then(r=>r[0].h);
console.log('history B', JSON.stringify(hist));
// Hole 1: A 2 sips, challenge failed (easy: 0) → 2. B 4 sips −1 challenge −1 mulligan → 2. Holes 2–4
// unscored → cap (par+2) each, +6. Both +4 / 22 total → tied first; Alice wins the name tie-break.
check(hist[0].myToPar === 4 && hist[0].myRank === 1 && hist[0].winnerName === 'Alice', 'history applies challenges, mulligans and the missing-hole rule');
const re = (await as(A, 'select rematch($1) id', [lobby]))[0].id;
console.log('rematch members', (await q('select count(*) from lobby_players where lobby_id=$1',[re])).rows[0].count);
await as(A, 'select leave_lobby($1)', [re]);
console.log('rematch host now', (await q('select host_id=$2 as b from lobbies where id=$1',[re,B])).rows[0].b);
await as(B, 'select leave_lobby($1)', [re]);
console.log('rematch deleted', (await q('select count(*) from lobbies where id=$1',[re])).rows[0].count === 0);
// mulligan twice in a game
const l2 = (await as(A, 'select create_lobby() as id'))[0].id;
await as(A, 'select update_settings($1,$2)', [l2, {holes:3, difficulty:'hard', options:{mulligans:true}}]);
await expectErr(A, 'select set_route($1,$2,$3)', [l2, JSON.stringify([1,2,3].map(n=>({number:n, par:5, venue:venue(n), challenge:null, leg:null}))), '[]'], 'INVALID_STATE');
await as(A, 'select set_route($1,$2,$3)', [l2, JSON.stringify([1,2,3].map(n=>({number:n, par:2, venue:venue(n), challenge:null, leg:null}))), '[]']);
await as(A, 'select start_game($1)', [l2]); await as(A, 'select advance_hole($1)', [l2]);
await as(A, 'select submit_score($1,1,$2,5,0,true,null)', [l2, A]);
await expectErr(A, 'select submit_score($1,2,$2,5,0,true,null)', [l2, A], 'MULLIGAN_USED');
// profile pictures: own folder only, never an outside URL
await as(A, 'update profiles set avatar_path = $1 where id = $2', [`${A}/avatar-1.jpg`, A]);
check((await q('select avatar_path from profiles where id=$1',[A])).rows[0].avatar_path === `${A}/avatar-1.jpg`, 'owner sets avatar_path');
await expectErr(A, 'update profiles set avatar_path = $1 where id = $2', [`${B}/avatar-1.jpg`, A], 'check constraint');
await expectErr(A, 'update profiles set avatar_path = $1 where id = $2', ['https://example.com/x.jpg', A], 'check constraint');
await as(A, `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${A}/avatar-1.jpg`]);
await expectErr(A, `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${B}/avatar-1.jpg`], 'row-level security');
const st2 = (await as(B, 'select get_lobby_state($1) s', [lobby]))[0].s;
check(st2.players.find(p=>p.userId===A).avatarPath === `${A}/avatar-1.jpg`, 'lobby state carries avatarPath');
// profiles: only public columns are readable (premium_source would leak promo codes)
await q(`update profiles set premium_source = 'promo:SECRET42' where id = $1`, [A]);
const visible = await as(B, 'select id, display_name, avatar_color, avatar_path, is_premium from profiles where id = $1', [A]);
check(visible.length === 1 && visible[0].display_name === 'Alice' && visible[0].is_premium === true, 'other players can still read public profile columns');
await expectErr(B, 'select premium_source from profiles where id = $1', [A], 'permission denied');
await expectErr(A, 'select premium_source from profiles where id = $1', [A], 'permission denied');
await expectErr(B, 'select * from profiles', [], 'permission denied');
await expectErr(B, 'select created_at from profiles', [], 'permission denied');
await as(A, 'update profiles set display_name = $1 where id = $2', ['Alice', A]);
check(true, 'owner can still update own profile (needs SELECT on id)');
// rate limiting
const hits = [];
for (let i = 0; i < 3; i++) hits.push((await as(A, `select consume_rate_limit('places', 2, 60) ok`))[0].ok);
check(JSON.stringify(hits) === '[true,true,false]', `rate limit allows 2 then blocks (${hits})`);
check((await as(B, `select consume_rate_limit('places', 2, 60) ok`))[0].ok === true, 'rate limits are per user');
check(Number((await as(A, 'select count(*) c from rate_limits'))[0].c) === 0, 'rate-limit counters are invisible to clients');
await expectErr(A, `insert into rate_limits (user_id, bucket, window_start) values ($1, 'places', now())`, [A], 'permission denied');
// Google Maps content: only place ID + coordinates are stored, coordinates for ≤ 30 days
const storedVenue = (await q('select venue, leg from holes where lobby_id=$1 and number=1',[lobby])).rows[0];
check(JSON.stringify(Object.keys(storedVenue.venue).sort()) === '["lat","lng","placeId","source"]', `hole venue keeps only placeId/lat/lng/source (${Object.keys(storedVenue.venue)})`);
const storedCandidates = (await q('select candidates from lobbies where id=$1',[lobby])).rows[0].candidates;
check(storedCandidates.length === 1 && !('name' in storedCandidates[0]) && !('rating' in storedCandidates[0]), 'candidates are stripped too');
const l5 = (await as(B, 'select create_lobby() as id'))[0].id;
await as(B, 'select update_settings($1,$2)', [l5, {holes:3, difficulty:'hard', start:{lat:55.67,lng:12.57,label:'Nyhavn'}}]);
check((await q('select geo_cached_at is not null as b from lobbies where id=$1',[l5])).rows[0].b, 'choosing a start point starts the 30-day clock');
await as(B, 'select set_route($1,$2,$3)', [l5, JSON.stringify([1,2,3].map(n=>({number:n, par:2, venue:venue(n), challenge:null,
  leg:{distanceMeters:500, durationSeconds:400, polyline:'_p~iF~ps|U_ulLnnqC', source:'google'}}))), JSON.stringify([venue(8), venue(9)])]);
const leg5 = (await q('select leg from holes where lobby_id=$1 and number=1',[l5])).rows[0].leg;
check(leg5.polyline === '_p~iF~ps|U_ulLnnqC' && leg5.source === 'google' && JSON.stringify(Object.keys(leg5).sort()) === '["polyline","source"]', `Google walking legs keep only the path, not distance/time (${JSON.stringify(leg5)})`);
await expectErr(B, 'select purge_expired_geo()', [], 'permission denied');
check(await q('select purge_expired_geo() n').then(r=>r.rows[0].n) === 0, 'nothing is purged before 30 days');
await q(`update lobbies set geo_cached_at = now() - interval '31 days' where id = any($1)`, [[lobby, l5]]);
const scoresBefore = (await q('select count(*) c from scores where lobby_id=$1',[lobby])).rows[0].c;
check(await q('select purge_expired_geo() n').then(r=>r.rows[0].n) === 2, 'expired lobbies are purged');
const purgedHole = (await q('select venue, leg from holes where lobby_id=$1 and number=1',[lobby])).rows[0];
check(purgedHole && !('lat' in purgedHole.venue) && purgedHole.venue.placeId === 'p1' && purgedHole.leg === null, 'finished game keeps only the place ID');
check((await q('select count(*) c from scores where lobby_id=$1',[lobby])).rows[0].c === scoresBefore, 'scores survive the purge');
const purgedLobby = (await q('select settings, candidates, geo_cached_at from lobbies where id=$1',[lobby])).rows[0];
check(purgedLobby.settings.start === null && purgedLobby.candidates.length === 0 && purgedLobby.geo_cached_at === null, 'start point and candidates are deleted, clock reset');
check((await as(B, 'select list_history() h'))[0].h.some(h=>h.lobbyId===lobby), 'history still lists the purged game');
const r5 = (await q('select status, candidates from lobbies where id=$1',[l5])).rows[0];
check(r5.status === 'waiting' && r5.candidates.length === 0 && (await q('select count(*) c from holes where lobby_id=$1',[l5])).rows[0].c == 0, 'an unstarted course past 30 days is dropped');
await q('delete from lobbies where id=$1', [l5]);


// l3: A hosts a premium game in progress with B. l4: A hosts a waiting lobby with B (12 holes).
const l3 = (await as(A, 'select create_lobby() as id'))[0].id;
const l3code = (await q('select code from lobbies where id=$1',[l3])).rows[0].code;
await as(B, 'select join_lobby($1)', [l3code]);
await as(A, 'select update_settings($1,$2)', [l3, {holes:4, difficulty:'easy', options:{challenges:true, mulligans:true}}]);
await as(A, 'select set_route($1,$2,$3)', [l3, JSON.stringify([1,2,3,4].map(n=>({number:n, par:4, venue:venue(n), challenge:'c', leg:null}))), '[]']);
await as(A, 'select start_game($1)', [l3]);
await as(A, 'select submit_score($1,1,$2,3,0,false,null)', [l3, B]);
const l4 = (await as(A, 'select create_lobby() as id'))[0].id;
await as(B, 'select join_lobby($1)', [(await q('select code from lobbies where id=$1',[l4])).rows[0].code]);
await as(A, 'select update_settings($1,$2)', [l4, {holes:12, difficulty:'easy', options:{challenges:true}}]);
const historyBefore = (await as(B, 'select list_history() h'))[0].h;
check((await q('select count(*) c from scores where entered_by=$1 and user_id<>$1',[A])).rows[0].c > 0, 'setup: A typed in scores for B');
await q('delete from auth.users where id=$1', [A]);
check((await q('select count(*) c from profiles where id=$1',[A])).rows[0].c == 0, 'deleting the auth user deletes the profile');
const finished = (await q('select host_id, status from lobbies where id=$1',[lobby])).rows[0];
check(finished?.host_id === B && finished.status === 'finished', 'finished game survives; B is now host');
const historyAfter = (await as(B, 'select list_history() h'))[0].h;
check(historyAfter.length === historyBefore.length && historyAfter.some(h=>h.lobbyId===lobby), "B's history keeps the game A hosted");
check((await q('select count(*) c from scores where lobby_id=$1 and user_id=$2',[lobby, B])).rows[0].c == 1, "B's scores survive");
check((await q('select count(*) c from scores where user_id=$1',[A])).rows[0].c == 0, "A's own scores are deleted");
check((await q('select entered_by from scores where lobby_id=$1 and user_id=$2 and hole_number=1',[lobby, B])).rows[0].entered_by === null, 'scores A typed for B keep their value, entered_by is cleared');
const ban = (await q('select banned_by from lobby_bans where lobby_id=$1 and user_id=$2',[lobby, C])).rows[0];
check(ban && ban.banned_by === null, "a ban issued by A stays in force");
check((await q('select count(*) c from lobbies where id=$1',[l2])).rows[0].c == 0, 'a lobby only A was in is deleted');
const playing = (await q('select host_id, status, settings from lobbies where id=$1',[l3])).rows[0];
check(playing.host_id === B && playing.status === 'playing' && playing.settings.options.challenges === true, 'game in progress continues under B with its settings');
const waiting = (await q('select host_id, settings from lobbies where id=$1',[l4])).rows[0];
check(waiting.host_id === B && waiting.settings.holes === 9 && waiting.settings.options.challenges === false, 'waiting lobby goes to B with free settings');
await as(B, 'select advance_hole($1)', [l3]);
check(true, 'new host can run the game');
console.log(failures ? `${failures} FAILED` : 'all db checks passed');
process.exit(failures ? 1 : 0);
