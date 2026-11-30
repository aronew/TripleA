// NOTE (engine, wave 2): melee moved to F (LMB now fires the gun); clicks below were remapped to KeyF so M1 melee probes stay valid.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright'); import fs from 'fs';
const OUT='captures/critic-gameplay/r5'; const R={slam:[],errs:[]};
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
async function fresh(){const ctx=await b.newContext({viewport:{width:1280,height:720}});const pg=await ctx.newPage();pg.on('pageerror',e=>R.errs.push(e.message));
 await pg.goto('http://localhost:5120/?scene=lab');await pg.waitForFunction(()=>window.__game?.player);await pg.waitForTimeout(1200);await pg.mouse.move(900,360);return {ctx,pg};}
// slam leads: use game-time detection of active to compute actual lead
for(const pre of [9999,550,450,400,350,325,300,275,250,225,200,175,150,125,100,75,50,25])for(const rep of [0]){
  const {ctx,pg}=await fresh();
  await pg.evaluate(()=>{const p=__game.player;__game.spawn('forge_brute',p.x+62,p.y)});
  let atk=null;
  await pg.waitForFunction(()=>__game.enemies()[0]?.state==='windup',null,{timeout:6000,polling:'raf'}).catch(()=>{});
  const w0=await pg.evaluate(()=>{window.__dashAt=null;window.__actAt=null;const f=()=>{const g=__game;if(g.player.state==='dash'&&__dashAt==null)__dashAt=g.timing.gameMs;if(g.enemies()[0]?.state==='active'&&__actAt==null)__actAt=g.timing.gameMs;requestAnimationFrame(f)};f();const e=g=>0;return __game.timing.gameMs});
  atk=await pg.evaluate(()=>__game.world().enemies()[0].atk?.id);
  const W=atk==='sweep'?550:700; await pg.waitForTimeout(Math.max(0,W-pre-40));
  if(pre<9000) await pg.keyboard.press('Space'); await pg.waitForTimeout(1300);
  const r=await pg.evaluate(()=>({hp:__game.player.hp,d:__dashAt,a:__actAt,pd:__game.stats.perfectDodges}));
  R.slam.push({pre,atk,lead:r.a&&r.d?Math.round(r.a-r.d):null,hp:r.hp,pd:r.pd}); await ctx.close();}
// G-010 lossless: slow-mo heavy charge with brute, PNG every 120ms
{const {ctx,pg}=await fresh();
 await pg.evaluate(()=>{__game.godmode(true);const p=__game.player;__game.spawn('cinder_husk',p.x+34,p.y);__game.spawn('forge_brute',p.x+40,p.y+60)});
 await pg.waitForTimeout(300); await pg.evaluate(()=>__game.timeScale(0.25));
 for(let i=0;i<3;i++){await pg.keyboard.down('KeyF');await pg.waitForTimeout(40);await pg.keyboard.up('KeyF');await pg.waitForTimeout(1100);}
 await pg.waitForTimeout(1500); await pg.mouse.move(800,560); await pg.keyboard.down('KeyF');
 for(let i=0;i<12;i++){await pg.screenshot({path:`${OUT}/png/c_${String(i).padStart(2,'0')}.png`});await pg.waitForTimeout(60);}
 await pg.keyboard.up('KeyF'); await ctx.close();}
if(0)// snag
{const {ctx,pg}=await fresh(); R.snag=[];
 for(let k=0;k<8;k++){const a=k*Math.PI/4;const keys=[];if(Math.cos(a)>.3)keys.push('KeyD');if(Math.cos(a)<-.3)keys.push('KeyA');if(Math.sin(a)>.3)keys.push('KeyS');if(Math.sin(a)<-.3)keys.push('KeyW');
  await pg.evaluate(()=>__game.teleport(320,200)); await pg.mouse.move(640+300*Math.cos(a),360+300*Math.sin(a));
  for(const kk of keys)await pg.keyboard.down(kk); const tr=[];
  for(let i=0;i<14;i++){if(i%3==1)await pg.keyboard.press('Space');await pg.waitForTimeout(150);tr.push(await pg.evaluate(()=>[Math.round(__game.player.x),Math.round(__game.player.y),__game.player.hp]));}
  for(const kk of keys)await pg.keyboard.up(kk); R.snag.push({k,keys:keys.join('+'),tr}); await pg.screenshot({path:`${OUT}/props-${k}.png`});}
 await ctx.close();}
fs.writeFileSync(OUT+'/r4.json',JSON.stringify(R)); await b.close();
console.log(JSON.stringify(R.slam)); console.log('errs',R.errs.length);
for(const s of R.snag||[])console.log(s.k,s.keys,s.tr.map(t=>t.join(',')).join(' '));
