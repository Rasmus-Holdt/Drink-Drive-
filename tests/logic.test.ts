import { generatePars, expectedPar } from '../src/lib/game/par';
import { planRoute, haversine, decodePolyline, legFromPolyline } from '../src/lib/game/route';
import { storableHole, withLegMetrics } from '../src/lib/venueStorage';
import { computeStandings, netScore } from '../src/lib/game/scoring';
import { DEFAULT_SETTINGS } from '../src/lib/game/rules';
import { computeAwards } from '../src/lib/game/awards';
import { introLine, periodLabel, priceLine } from '../src/lib/billingOffer';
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
// paywall price text (store values from RevenueCat)
ok(periodLabel('P1M')==='month' && periodLabel('P3M')==='3 months' && periodLabel('P1Y')==='year' && periodLabel('P7D')==='week' && periodLabel(null)===null, 'subscription periods read as words');
const offer = { priceString: '29,00 kr.', period: 'P1M', intro: null };
ok(priceLine(offer)==='29,00 kr. / month' && introLine(offer)===null, 'price line shows store price and period');
ok(introLine({...offer, intro:{price:0, priceString:'0,00 kr.', period:'P1W', cycles:1}})==='1 week free, then 29,00 kr. / month', `free trial: ${introLine({...offer, intro:{price:0, priceString:'0,00 kr.', period:'P1W', cycles:1}})}`);
ok(introLine({...offer, intro:{price:9, priceString:'9,00 kr.', period:'P1M', cycles:3}})==='9,00 kr. per month for the first 3 months, then 29,00 kr. / month', 'paid intro offer over several periods');
ok(introLine({...offer, intro:{price:5, priceString:'5,00 kr.', period:'P1M', cycles:1}})==='5,00 kr. per month for the first month, then 29,00 kr. / month', 'paid intro offer for one period');
ok(priceLine({ priceString: '99,00 kr.', period: null, intro: null })==='99,00 kr.', 'one-time purchase shows just the price');
// Google Maps content: what may be stored
const stored = storableHole({ number:1, par:3, challenge:null,
  venue: { placeId:'p1', lat:55.6, lng:12.5, source:'google', name:'Bar', address:'x', primaryType:'bar', mapsUri:'u' } as never,
  leg: { distanceMeters: 999, durationSeconds: 999, polyline: '_p~iF~ps|U_ulLnnqC', source: 'google' } });
ok(JSON.stringify(Object.keys(stored.venue).sort())==='["lat","lng","placeId","source"]', 'stored venue = place ID + coordinates only');
ok(JSON.stringify(stored.leg)==='{"polyline":"_p~iF~ps|U_ulLnnqC","source":"google"}', 'stored leg = path only, no Google distance/time');
const measured = withLegMetrics(stored.leg)!;
const direct = haversine({lat:38.5,lng:-120.2},{lat:40.7,lng:-120.95});
ok(Math.abs(measured.distanceMeters - direct) < 2 && measured.durationSeconds > 0, `distance measured along the path (${measured.distanceMeters} m)`);
ok(legFromPolyline('_p~iF~ps|U_ulLnnqC').source==='google', 'derived legs stay marked as Google paths');
process.exit(fail?1:0);
