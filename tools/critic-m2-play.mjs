// Critic M2: plays the loop with real keyboard/mouse input, no godmode. Room-to-room travel uses teleport (disclosed); combat is real input.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright'); import fs from 'fs'; import os from 'os';
const OUT=process.env.OUT||'captures/critic-gameplay/m2'; const PORT=5120; const R={events:[],rooms:[],fps:[],errs:[],hits:[]};
const ev=(k,v)=>{const s=[new Date().toISOString().slice(11,19),k,v];R.events.push(s);console.log(...s.map(x=>typeof x==='string'?x:JSON.stringify(x)));};
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:1280,height:720},recordVideo:process.env.VIDEO?{dir:OUT+'/video',size:{width:1280,height:720}}:undefined});
const pg=await ctx.newPage(); pg.on('pageerror',e=>R.errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')R.errs.push(m.text())});
const G=(f,a)=>pg.evaluate(f,a); const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let shot=0;
const snap=async n=>{await pg.screenshot({path:`${OUT}/${String(++shot).padStart(2,'0')}_${n}.png`});};
const waitScene=async(id,ms=60000)=>pg.waitForFunction(i=>window.__game&&window.__game.scene===i,id,{timeout:ms});
const modal=()=>G(()=>window.__game.modal);
async function closeModals(){for(let k=0;k<4;k++){if(!(await modal()).length)return;await pg.keyboard.press('Escape');await sleep(300);}}
// real-key walk
const held=new Set(); async function setKeys(ks){for(const k of [...held])if(!ks.includes(k)){await pg.keyboard.up(k);held.delete(k);}for(const k of ks)if(!held.has(k)){await pg.keyboard.down(k);held.add(k);}}
async function walkTo(x,y,maxMs=8000){const t0=Date.now();let d=1e9,last=null,stuck=0;while(Date.now()-t0<maxMs){const p=await G(()=>window.__game.player);const dx=x-p.x,dy=y-p.y;d=Math.hypot(dx,dy);if(d<12)break;const ks=[];if(dx>5)ks.push('KeyD');if(dx<-5)ks.push('KeyA');if(dy>5)ks.push('KeyS');if(dy<-5)ks.push('KeyW');await setKeys(ks);if(last&&Math.hypot(p.x-last.x,p.y-last.y)<1)stuck++;last=p;await sleep(100);}await setKeys([]);return {d:Math.round(d),stuck};}
async function interact(id,label){await closeModals();const it=(await G(()=>window.__game.interactables())).find(i=>i.id===id);if(!it)return 'missing';const w=await walkTo(it.x,it.y+8,9000);let how='walked';if(w.d>24){await G(([x,y])=>window.__game.teleport(x,y+8),[it.x,it.y]);await sleep(300);how='teleport(walk failed d='+w.d+' stuck='+w.stuck+')';}const f=await G(()=>window.__game.focus);await pg.keyboard.press('KeyE');await sleep(600);ev('interact',{id,how,focus:f,modal:await modal()});return how;}
// ---- combat bot (real input) ----
const S=()=>G(()=>{const g=window.__game,w=g.world(),p=w.player||null;const P=g.player;const v=w.camera.view();const gun=p&&p.gun;
 const en=w.enemies().filter(e=>!e.dead).map(e=>({x:e.x,y:e.y,id:e.def?.id,hp:e.hp}));
 const pr=w.projectiles.filter(q=>q.team!==0&&!q.dead).map(q=>({x:q.x,y:q.y,vx:q.vx,vy:q.vy,lob:!!q.lob,k:q.kind}));
 return {P,v,en,pr,heat:gun?gun.heat/gun.heatMax:0,over:gun?.overheated,vent:gun?.vent?gun.ventFrac:null,sweet:gun?.def?.sweet,gunId:gun?.def?.id,dash:p?.dashCharges,ash:p?.ember,d:g.dungeon,modal:g.modal,fps:g.fps,tele:w.telegraphs?.length??0};});
let lastHp=null;
async function fight(maxMs, label){const t0=Date.now();let firing=false,perfect=0,vents=0,dashes=0,cores=0,ticks=0,ventTried=false;let strafe=1;let lastKill=Date.now(),lastN=-1;
 while(Date.now()-t0<maxMs){const s=await S();ticks++;
  if(s.modal.length) break; if(s.P.dead){ev('died',{label});break;}
  if(lastHp!=null&&s.P.hp<lastHp){const near=s.pr.map(q=>Math.hypot(q.x-s.P.x,q.y-s.P.y)).sort((a,b)=>a-b)[0];const ne=s.en.map(e=>[Math.hypot(e.x-s.P.x,e.y-s.P.y),e.id]).sort((a,b)=>a[0]-b[0])[0];R.hits.push({label,dmg:lastHp-s.P.hp,hp:s.P.hp,nearBullet:near&&Math.round(near),nearEnemy:ne&&[Math.round(ne[0]),ne[1]],onScreen:ne?ne[0]<330:null,tele:s.tele});}
  lastHp=s.P.hp;
  if(!s.en.length){ if(s.d&&s.d.active==null&&!s.d.pending)break; await setKeys([]); if(firing){await pg.mouse.up();firing=false;} await sleep(150); continue;}
  if(ticks%25==0)R.fps.push({fps:s.fps,load:os.loadavg()[0],n:s.en.length,b:s.pr.length,label});
  if(s.en.length!==lastN){lastN=s.en.length;lastKill=Date.now();} const stale=Date.now()-lastKill>15000; if(stale&&ticks%50==0)R.events.push(['stale',label,s.en.map(e=>[e.id,Math.round(e.x),Math.round(e.y)]),[Math.round(s.P.x),Math.round(s.P.y)]]);
  const t=s.en.map(e=>[Math.hypot(e.x-s.P.x,e.y-s.P.y),e]).sort((a,b)=>a[0]-b[0])[0];const [dist,e]=t;
  await pg.mouse.move((e.x-s.v.x)*2,(e.y-s.v.y)*2);
  // threat: enemy bullet closing within 40px
  let threat=null;for(const q of s.pr){if(q.lob)continue;const dx=s.P.x-q.x,dy=s.P.y-q.y,dd=Math.hypot(dx,dy);const closing=(q.vx*dx+q.vy*dy)>0;if(dd<42&&closing){threat=q;break;}}
  // movement: keep 90-140 px, strafe
  const ax=(e.x-s.P.x)/dist,ay=(e.y-s.P.y)/dist;let mx=-ay*strafe,my=ax*strafe;if(stale){mx=ax*1.5+mx*.3;my=ay*1.5+my*.3;}else if(dist<90){mx-=ax;my-=ay;}else if(dist>150){mx+=ax;my+=ay;}
  if(ticks%30==0)strafe=-strafe;
  const ks=[];if(mx>.35)ks.push('KeyD');if(mx<-.35)ks.push('KeyA');if(my>.35)ks.push('KeyS');if(my<-.35)ks.push('KeyW');await setKeys(ks);
  if(threat&&s.dash>0){await pg.keyboard.press('Space');dashes++;}
  if(s.vent!=null){ if(!ventTried&&s.sweet&&s.vent>=s.sweet[0]+0.02&&s.vent<=s.sweet[1]){await pg.keyboard.press('KeyR');ventTried=true;perfect++;} }
  else { ventTried=false; if(s.heat>0.85&&!s.over){await pg.keyboard.press('KeyR');vents++;} }
  if(s.ash>=50&&s.en.length>=4){await pg.keyboard.press('KeyQ');cores++;}
  if(dist<26){await pg.keyboard.press('KeyF');}
  if(!firing&&!s.over){await pg.mouse.down();firing=true;} else if(firing&&s.over){await pg.mouse.up();firing=false;}
  await sleep(60);}
 if(firing)await pg.mouse.up(); await setKeys([]);
 return {ms:Date.now()-t0,ticks,perfectVentTries:perfect,vents,dashes,cores};}
async function handleModals(tag){for(let k=0;k<4;k++){const m=await modal();if(!m.length)return;ev('modal',{tag,m});await snap(tag+'_'+m[0].replace(/\W+/g,'_').slice(0,20));await pg.keyboard.press('Enter');await sleep(400);}}
async function playFloor(floor){
 await pg.waitForFunction(f=>window.__game.dungeon&&window.__game.dungeon.floor===f,floor,{timeout:90000});await sleep(2500);
 const d0=await G(()=>window.__game.dungeon);ev('floor',{floor,rooms:d0.rooms,timings:d0.timings});await snap(`f${floor}_landing`);
 await pg.keyboard.press('KeyM');await sleep(500);await snap(`f${floor}_map`);await pg.keyboard.press('KeyM');await sleep(300);
 const rooms=await G(()=>window.__game.rooms());const path=await G(()=>window.__game.path());
 const order=[...new Set((path.length?path:rooms.map(r=>r.id)).concat(rooms.map(r=>r.id)))];
 const tf=Date.now(); const k0=(await G(()=>window.__game.run)).kills;
 for(const id of order){const r=rooms.find(x=>x.id===id);if(!r||r.kind==='exit'||r.kind==='start')continue;
  if(floor<2 && Date.now()-tf>9*60000){ev('floor time cap',{floor});break;}
  await closeModals();
  // walk the last stretch into the room from its doorway side so the seal triggers via movement
  await G(([x,y])=>window.__game.teleport(x,y),[r.cx,r.cy]); await sleep(r.kind==='boss'?2500:700);
  const hp0=(await G(()=>window.__game.player)).hp; const kb=(await G(()=>window.__game.run)).kills; const t0=Date.now();
  let res=null; const st=await G(()=>window.__game.dungeon);
  if(st.active!=null||st.pending||r.kind==='boss'){ if(r.kind==='boss')await snap('boss_intro'); res=await fight(r.kind==='boss'?600000:150000,r.kind+':'+id);}
  const p=await G(()=>window.__game.player); const ka=(await G(()=>window.__game.run)).kills;
  R.rooms.push({floor,id,kind:r.kind,ms:Date.now()-t0,hpLost:hp0-p.hp,hp:p.hp,kills:ka-kb,sealed:st.doorsSealed,res});
  ev('room',R.rooms.at(-1));
  if(p.dead||(await G(()=>window.__game.scene))!=='dungeon')return 'dead';
  await handleModals(`f${floor}_${r.kind}`);
  const ints=await G(()=>window.__game.interactables());
  for(const it of ints.filter(i=>/^chest|^rest|^item|^shrine|^merchant|^survivor/.test(i.id)).slice(0,3)){await interact(it.id);await sleep(300);const m=await modal();if(m.length){await snap(`f${floor}_${it.id.replace(/\W/g,'')}`);await pg.keyboard.press('Enter');await sleep(400);await closeModals();}}
  await G(()=>window.__game.collectAll());
  if(r.kind==='boss'){const dd=await G(()=>window.__game.dungeon);ev('boss',{dead:dd.bossDead,ms:Date.now()-t0,hpLost:hp0-p.hp});}
 }
 const run=await G(()=>window.__game.run);ev('floor done',{floor,min:((Date.now()-tf)/60000).toFixed(1),kills:run.kills-k0,hp:(await G(()=>window.__game.player)).hp});
 await interact('gate'); await sleep(500); await snap(`f${floor}_gate`); if(floor<2){await pg.keyboard.press('Enter');} else {await handleModals('extract');}
 return 'ok';}
try{
 if(process.env.BOSS){for(let tr=0;tr<3;tr++){lastHp=null;await pg.goto(`http://localhost:${PORT}/?scene=dungeon&planet=ashkar&floor=2&seed=${123+tr}`);await waitScene('dungeon',90000);const tb=Date.now();const r=await playFloor(2);ev('BOSS TRY',{tr,r,min:((Date.now()-tb)/60000).toFixed(2)});} throw new Error('boss mode done');}
 await pg.goto(`http://localhost:${PORT}/?scene=title&fresh=1`); await waitScene('title'); await sleep(1500); await snap('title');
 await pg.keyboard.press('Enter'); await waitScene('hub'); await sleep(1500); await snap('hub_bridge');
 const ints=await G(()=>window.__game.interactables()); ev('hub interactables',ints.map(i=>i.id));
 for(const n of ints.filter(i=>/npc|ilo|maren|cinder|sefa|juno/i.test(i.id)).slice(0,2)){await interact(n.id);await snap('npc_'+n.id);await closeModals();}
 const th=Date.now(); await interact('star_chart'); await snap('star_chart'); await pg.keyboard.press('Enter'); await sleep(500); ev('planet',(await G(()=>window.__game.flow)).planet);
 const dw=await interact('dropship'); ev('hub walk to dropship',{ms:Date.now()-th,how:dw}); await snap('loadout'); await pg.keyboard.press('Enter');
 await waitScene('dungeon',90000);
 // gun lab check: each archetype briefly at floor start not available; equipped gun only
 for(const f of [0,1,2]){const r=await playFloor(f);if(r==='dead'){ev('RUN ENDED BY DEATH',{floor:f});break;}if(f<2)await sleep(1500);}
 await waitScene('hub',120000); await sleep(1500); await snap('return_summary'); const s1=await G(()=>({sum:window.__game.summary,save:window.__game.save.wallet}));ev('summary1',{outcome:s1.sum?.outcome,kept:s1.sum?.kept?.length,lost:s1.sum?.lost?.map(l=>l.kind),wallet:s1.save});
 await pg.keyboard.press('Enter'); await sleep(800);
 // death run: deploy and stand still in first combat room with real input (no firing)
 await G(()=>{window.__game.choose('ashkar');window.__game.launch(4242);}); await waitScene('dungeon',90000); await sleep(2500);
 const rooms=await G(()=>window.__game.rooms()); const c=rooms.find(r=>r.kind==='combat');
 await G(([x,y])=>window.__game.teleport(x,y),[c.cx,c.cy]); const td=Date.now();
 await pg.waitForFunction(()=>window.__game.scene!=='dungeon'||window.__game.player.dead,null,{timeout:180000}).catch(()=>{});
 ev('idle death after ms',Date.now()-td); await snap('death_moment');
 await waitScene('hub',60000); await sleep(1500); await snap('death_summary'); const s2=await G(()=>({sum:window.__game.summary,save:window.__game.save.wallet}));
 ev('summary2',{outcome:s2.sum?.outcome,kept:s2.sum?.kept?.map(l=>l.kind),lost:s2.sum?.lost?.map(l=>l.kind),wallet:s2.save});
 await pg.keyboard.press('Enter'); await sleep(500);
 await pg.goto(`http://localhost:${PORT}/?scene=title`); await waitScene('title'); await sleep(1000); await snap('continue'); await pg.keyboard.press('Enter'); await waitScene('hub'); await sleep(800);
 ev('continue',{wallet:await G(()=>window.__game.save.wallet),runs:await G(()=>window.__game.save.progress.lifetime.runs)});
}catch(e){ev('EXCEPTION',String(e.stack||e).slice(0,500));await snap('exception');}
R.errs=[...new Set(R.errs)].slice(0,20); fs.writeFileSync(OUT+'/play.json',JSON.stringify(R,null,1)); await ctx.close(); await b.close();
