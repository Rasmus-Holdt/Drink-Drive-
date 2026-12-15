import { generatePars, expectedPar } from '../src/lib/game/par';
import { planRoute, haversine, decodePolyline } from '../src/lib/game/route';
import { computeStandings, netScore } from '../src/lib/game/scoring';
import { DEFAULT_SETTINGS } from '../src/lib/game/rules';
import { computeAwards } from '../src/lib/game/awards';
import { cameraFocus, coordsKey, isSinglePlace, parseCoordsKey } from '../src/components/map/camera';
import { holeLook, routeLegs } from '../src/components/map/legs';
import { DEFAULT_MIN_RATING, DEFAULT_VENUE_MIX, MIN_VENUE_REVIEWS, sanitizeSettings } from '../src/lib/game/rules';
import * as places from '../supabase/functions/places/venues';
import type { LatLng } from '../src/lib/types';
let fail = 0; const ok = (c: boolean, m: string) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fail++; };
for (const d of ['easy','medium','hard'] as const) for (const n of [3,6,9,18]) {
  for (let s = 0; s < 50; s++) {
    const p = generatePars(n, d, 'seed'+s);
    const tot = p.reduce((a,b)=>a+b,0), target = Math.round(expectedPar(d)*n);
    const range = {easy:[4,6],medium:[3,5],hard:[2,3]}[d];
    if (p.length!==n || Math.abs(tot-target)>1 || p.some(x=>x<range[0]||x>range[1])) { ok(false, `${d} ${n} ${p}`); break; }
  }
}
ok(true, 'pars within range and total ±1 (600 courses)');
ok(JSON.stringify(generatePars(6,'medium','x'))===JSON.stringify(generatePars(6,'medium','x')), 'pars deterministic per seed');
const start = {lat:55.68,lng:12.59};
const venues = Array.from({length:20},(_,i)=>({placeId:'v'+i,name:'V'+i,address:'',lat:55.68+Math.sin(i)*0.008,lng:12.59+Math.cos(i*1.7)*0.012,rating:4,ratingCount:1,primaryType:'bar',mapsUri:null,source:'sample' as const}));
const plan = planRoute(start, venues, 6, 1000);
ok(plan.venues.length===6 && plan.alternates.length===14, 'route picks 6, keeps 14 alternates');
// compare with random selection orders
let worse = 0; for (let t=0;t<200;t++){ const sh=[...plan.venues].sort(()=>Math.random()-0.5); let d=0,p:any=start; for(const v of sh){d+=haversine(p,v);p=v;} if (d+1<plan.totalMeters) worse++; }
ok(worse===0, `2-opt order never beaten by random permutations of the same stops (len ${Math.round(plan.totalMeters)}m)`);
try { planRoute(start, venues.slice(0,3), 6, 1000); ok(false,'should throw'); } catch(e){ ok(/Only 3/.test((e as Error).message), 'too few venues → clear error'); }
ok(JSON.stringify(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'))===JSON.stringify([{lat:38.5,lng:-120.2},{lat:40.7,lng:-120.95},{lat:43.252,lng:-126.453}]), 'polyline decoding matches Google reference');
const holes = [1,2,3].map(n=>({number:n,par:3,venue:venues[n],challenge:null,leg:null}));
const P = (id:string)=>({userId:id,displayName:id,avatarColor:'#fff',avatarUrl:null,isHost:false,joinedAt:''});
const S = (h:number,u:string,st:number,extra={})=>({holeNumber:h,userId:u,strokes:st,penalties:0,mulligan:false,challengeDone:null,enteredBy:u,updatedAt:'',...extra});
const settings = {...DEFAULT_SETTINGS, difficulty:'easy' as const, options:{...DEFAULT_SETTINGS.options, mulligans:true, hazards:true, challenges:true}};
ok(netScore(S(1,'a',9),holes[0],settings).net===5, 'easy cap = par+2');
ok(expectedPar('easy') > expectedPar('medium') && expectedPar('medium') > expectedPar('hard'), 'easy has the most sips per hole, hard the fewest');
ok(Math.min(...(['easy','medium','hard'] as const).flatMap(d=>generatePars(18,d,'min')))>=2, 'no difficulty ever sets par 1 (no downing a drink)');
ok(netScore(S(1,'a',3,{penalties:2,mulligan:true,challengeDone:true}),holes[0],settings).net===3, '3 +2 hazards −1 mulligan −1 challenge = 3');
ok(netScore(S(1,'a',1,{mulligan:true,challengeDone:true}),holes[0],settings).net===1, 'net never below 1');
const st = computeStandings([P('a'),P('b'),P('c'),P('d')], holes, [S(1,'a',3),S(2,'a',2),S(1,'b',2),S(2,'b',3),S(1,'c',4)], settings);
ok(st.map(s=>`${s.player.userId}${s.tied?'T':''}${s.rank}`).join(',')==='aT1,bT1,c3,d4', `ranking with ties & unplayed last: ${st.map(s=>s.player.userId+s.rank).join(',')}`);
const fin = computeStandings([P('a'),P('b')], holes, [S(1,'a',1),S(1,'b',3),S(2,'b',3),S(3,'b',3)], settings, { fillMissing: true });
ok(fin[0].player.userId==='b' && fin[1].toPar===-2+2+2 && fin[0].toPar===0, `final results: skipping holes can't win (a=${fin.find(x=>x.player.userId==='a')!.toPar}, b=${fin.find(x=>x.player.userId==='b')!.toPar})`);
// cap off: a skipped hole costs at least the worst score anyone actually took there
const noCap = {...settings, options:{...settings.options, scoreCap:false}};
const nc = computeStandings([P('a'),P('b')], holes, [S(1,'a',12),S(2,'a',3),S(3,'a',3),S(2,'b',3),S(3,'b',3)], noCap, { fillMissing: true });
ok(nc[0].player.userId==='a' || nc[0].toPar===nc[1].toPar, `cap off: skipping a hole can't beat a 12 on it (a=${nc.find(x=>x.player.userId==='a')!.toPar}, b=${nc.find(x=>x.player.userId==='b')!.toPar})`);
// trophies
const h4 = [1,2,3,4].map(n=>({number:n,par:4,venue:venues[n],challenge:null,leg:null}));
const awSettings = {...DEFAULT_SETTINGS, difficulty:'medium' as const};
const aw = computeAwards([P('a'),P('b'),P('c')], h4, [
  S(1,'a',6),S(2,'a',6),S(3,'a',2),S(4,'a',2),   // last after 2, wins it at the end
  S(1,'b',3),S(2,'b',3),S(3,'b',5),S(4,'b',6),   // birdies early, fades
  S(1,'c',5),S(2,'c',5),S(3,'c',6),S(4,'c',6),
], awSettings);
const won = (id:string) => aw.find(x=>x.id===id)?.winners.map(w=>w.userId).sort().join(',');
ok(won('sniper')==='a,b', `sniper shared by two birdie-makers (${won('sniper')})`);
ok(won('clutch')==='a', 'clutch = best unique score on the last hole');
ok(won('comeback')==='a', 'comeback = biggest climb after halfway');
ok(won('wooden_spoon')==='c', 'wooden spoon = clear last place');
ok(computeAwards([P('a')], h4, [S(1,'a',3)], awSettings).length===0, 'no trophies in a solo game');
// map camera
const same = (a:LatLng[], b:LatLng[]) => coordsKey(a)===coordsKey(b);
ok(same(cameraFocus(start, h4, 1), [start, h4[0].venue]), 'camera frames start → hole 1 on the first hole');
ok(same(cameraFocus(start, h4, 3), [h4[1].venue, h4[2].venue]), 'camera frames the leg into the current hole');
ok(same(cameraFocus(start, h4), [start, ...h4.map(h=>h.venue)]), 'camera frames the whole route outside a round');
ok(same(cameraFocus(start, h4, 5), [start, ...h4.map(h=>h.venue)]), 'camera frames the whole route after the last hole');
ok(same(cameraFocus(null, h4, 1), [h4[0].venue]), 'no start: camera frames hole 1 alone');
const refetched = JSON.parse(JSON.stringify(h4));
ok(refetched[0]!==h4[0] && coordsKey(cameraFocus(start, refetched, 2))===coordsKey(cameraFocus(start, h4, 2)), 'refetched lobby with equal coordinates keeps the camera key');
ok(same(parseCoordsKey(coordsKey([start, venues[3]])), [start, venues[3]]), 'camera key round-trips');
ok(isSinglePlace([start]) && isSinglePlace([start, {...start}]) && !isSinglePlace([start, venues[0]]), 'single place detected');
// map legs (shared by the phone, web and schematic maps)
const legs = routeLegs(start, h4, 2);
ok(legs.length===4 && legs[0].path[0]===start && legs[1].path[0]===h4[0].venue && legs.every(l=>l.estimate), 'legs run start → hole 1 → hole 2 …, straight when there is no walking polyline');
ok(legs.map(l=>l.look).join()==='done,active,next,next' && holeLook(1)==='next', 'current hole stands out, finished holes fade');
const walked = routeLegs(start, [{...h4[0], leg:{distanceMeters:1, durationSeconds:1, polyline:'_p~iF~ps|U_ulLnnqC', source:'google' as const}}]);
ok(!walked[0].estimate && walked[0].path.length===2 && walked[0].path[1].lat===40.7, 'walking polyline is decoded for the map');
// venue quality (places Edge Function)
const at = { latitude: 55.33, longitude: 8.76 };
const good = (p: places.RatedPlace, min = places.minRatingFrom(undefined)) => places.isGoodVenue(p, min);
ok(!good({ location: at, rating: 5, userRatingCount: 1 }), 'a five-star stall with one review is not a hole');
ok(good({ location: at, rating: 4.2, userRatingCount: 120 }), 'a well-reviewed bar is a hole');
ok(!good({ location: at, rating: 3.4, userRatingCount: 300 }), 'default minimum rating is 3.5');
ok(good({ location: at, rating: 3.0, userRatingCount: 50 }, places.minRatingFrom(0)), '"Any" rating still needs enough reviews, but no minimum rating');
ok(!good({ location: at, rating: 4.5, userRatingCount: 80, businessStatus: 'CLOSED_TEMPORARILY' }), 'closed venues are skipped');
ok(!places.VENUE_TYPES.mixed.some((t) => t.includes('restaurant')) && places.VENUE_TYPES.alcohol_free.every((t) => !places.VENUE_TYPES.bars.includes(t)), 'no restaurants in Mixed; no bars in Alcohol-free');
ok(places.DEFAULT_MIN_RATING === DEFAULT_MIN_RATING && places.MIN_REVIEWS === MIN_VENUE_REVIEWS && DEFAULT_SETTINGS.minRating === 3.5, 'app and places function agree on the defaults');
ok(sanitizeSettings({ ...DEFAULT_SETTINGS, minRating: 2 }, false).minRating === 3.5 && sanitizeSettings({ ...DEFAULT_SETTINGS, minRating: 0 }, false).minRating === 0, 'invalid rating falls back to 3.5; "Any" is kept');
// default venue mix: bars & pubs; Mixed and Alcohol-free can still be picked
ok(DEFAULT_SETTINGS.venueMix === 'bars' && DEFAULT_VENUE_MIX === 'bars' && places.DEFAULT_MIX === DEFAULT_VENUE_MIX, 'new lobbies default to bars & pubs, in the app and the places function');
ok(sanitizeSettings({ ...DEFAULT_SETTINGS, venueMix: 'mixed' }, false).venueMix === 'mixed' && sanitizeSettings({ ...DEFAULT_SETTINGS, venueMix: 'alcohol_free' }, false).venueMix === 'alcohol_free', 'Mixed and Alcohol-free are kept');
ok(sanitizeSettings({ ...DEFAULT_SETTINGS, venueMix: 'nope' as never }, false).venueMix === 'bars' && sanitizeSettings({ ...DEFAULT_SETTINGS, venueMix: undefined as never }, false).venueMix === 'bars', 'missing or invalid venue mix falls back to bars');
process.exit(fail?1:0);
