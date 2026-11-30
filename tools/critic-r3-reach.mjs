// NOTE (engine, wave 2): melee moved to F (LMB now fires the gun); clicks below were remapped to KeyF so M1 melee probes stay valid.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright'); import fs from 'fs';
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:1280,height:720},recordVideo:{dir:'captures/critic-gameplay/r3/props',size:{width:1280,height:720}}}); const pg=await ctx.newPage(); pg.on('pageerror',e=>console.log('PAGEERR',e.message)); pg.on('framenavigated',f=>console.log('NAV',f.url()));
await pg.goto('http://localhost:5120/?scene=lab'); await pg.waitForFunction(()=>window.__game?.player); await pg.waitForTimeout(1200);
const out={reach:[],snag:[]};
for(const d of [30,40,46,52,58,64]) for(const ang of [0,0.6]){ // ang: enemy off-axis (rad) from aim
  await pg.evaluate(([d,a])=>{__game.clear();__game.godmode(true);const p=__game.player;__game.spawn('cinder_husk',p.x+d*Math.cos(a),p.y+d*Math.sin(a))},[d,ang]);
  await pg.mouse.move(1000,360); await pg.waitForTimeout(80);
  const h0=await pg.evaluate(()=>__game.enemies()[0]?.hp); await pg.keyboard.down('KeyF'); await pg.waitForTimeout(30); await pg.keyboard.up('KeyF'); await pg.waitForTimeout(350);
  out.reach.push({d,ang,hit:h0-(await pg.evaluate(()=>__game.enemies()[0]?.hp??0))});}
await pg.evaluate(()=>__game.clear());
// snag: run & dash in 8 directions from arena centre across props for 3s each, track stuck time
for(let k=0;k<8;k++){const a=k*Math.PI/4;const keys=[]; if(Math.cos(a)>.3)keys.push('KeyD'); if(Math.cos(a)<-.3)keys.push('KeyA'); if(Math.sin(a)>.3)keys.push('KeyS'); if(Math.sin(a)<-.3)keys.push('KeyW');
  await pg.evaluate(()=>__game.teleport(640/2,360/2+20));
  await pg.mouse.move(640+300*Math.cos(a),360+300*Math.sin(a));
  for(const kk of keys) await pg.keyboard.down(kk);
  const tr=[];for(let i=0;i<14;i++){ if(i%3==1) await pg.keyboard.press('Space'); await pg.waitForTimeout(150); tr.push(await pg.evaluate(()=>[Math.round(__game.player.x),Math.round(__game.player.y),__game.player.state]));}
  for(const kk of keys) await pg.keyboard.up(kk);
  out.snag.push({dir:k,keys:keys.join('+'),tr}); await pg.screenshot({path:`captures/critic-gameplay/r3/props-${k}.png`});}
fs.writeFileSync('captures/critic-gameplay/r3/reach.json',JSON.stringify(out)); await ctx.close(); await b.close();
console.log(JSON.stringify(out.reach)); for(const s of out.snag){const t=s.tr;let stuck=0;for(let i=1;i<t.length;i++)if(Math.hypot(t[i][0]-t[i-1][0],t[i][1]-t[i-1][1])<2)stuck++;console.log(s.dir,s.keys,'stuckSamples',stuck,'start',t[0],'end',t.at(-1))}
