// NOTE (engine, wave 2): melee moved to F (LMB now fires the gun); clicks below were remapped to KeyF so M1 melee probes stay valid.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs'; import os from 'os';
const OUT='captures/critic-gameplay/r3'; const R={}; const errs=[];
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await b.newContext({viewport:{width:1280,height:720},recordVideo:{dir:OUT,size:{width:1280,height:720}}});
const pg=await ctx.newPage(); pg.on('pageerror',e=>errs.push('pageerror '+e.message)); pg.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+' '+m.text())});
await pg.goto('http://localhost:5120/?scene=lab'); await pg.waitForFunction(()=>window.__game&&window.__game.player); await pg.waitForTimeout(1500);
await pg.mouse.move(900,360); await pg.mouse.click(640,360,{button:'middle'});
const G=(f,a)=>pg.evaluate(f,a);
// sampler: record per-rAF game state
await G(()=>{window.__S=[];const f=()=>{const g=window.__game;const p=g.player;window.__S.push({t:performance.now(),gm:g.timing.gameMs,x:p.x,y:p.y,vx:p.vx,vy:p.vy,st:p.state,sm:p.stateMs,mv:p.move,mm:p.moveMs,hp:p.hp,inv:p.inv,aim:p.aim,dash:p.dash,ember:p.ember});requestAnimationFrame(f)};f();window.__mark=(n)=>window.__S.push({mark:n,t:performance.now(),gm:window.__game.timing.gameMs})});
const mark=n=>G(n2=>window.__mark(n2),n); const take=async()=>{const s=await G(()=>{const s=window.__S;window.__S=[];return s});return s};
await take();
// 1 movement
await mark('Ddown'); await pg.keyboard.down('KeyD'); await pg.waitForTimeout(700); await mark('Dup'); await pg.keyboard.up('KeyD'); await pg.waitForTimeout(500);
R.move=await take();
// 2 light combo with mouse aim to the right then up
await G(()=>{__game.godmode(true);__game.clear();const p=__game.player;__game.spawn('training_dummy',p.x+30,p.y)}); await pg.waitForTimeout(400); await take();
await pg.mouse.move(900,360);
for(let i=0;i<3;i++){await mark('LMB'+i); await pg.keyboard.down('KeyF'); await pg.waitForTimeout(40); await pg.keyboard.up('KeyF'); await pg.waitForTimeout(260);}
await pg.waitForTimeout(600); R.combo=await take(); R.comboStats=await G(()=>({stats:__game.stats,log:__game.log?.slice?.(-20)}));
// 3 buffer: spam LMB during recovery quickly (mash 5 times 60ms)
for(let i=0;i<6;i++){await mark('mash'+i);await pg.keyboard.down('KeyF');await pg.waitForTimeout(20);await pg.keyboard.up('KeyF');await pg.waitForTimeout(60);}
await pg.waitForTimeout(800); R.mash=await take();
// 4 dash cancel out of light recovery
await mark('LMB'); await pg.keyboard.down('KeyF'); await pg.waitForTimeout(30); await pg.keyboard.up('KeyF'); await pg.waitForTimeout(170); await mark('SPACE'); await pg.keyboard.press('Space'); await pg.waitForTimeout(600); R.dashcancel=await take();
// 5 aim consistency: aim up-left
await pg.waitForTimeout(800); await pg.mouse.move(500,200); await pg.waitForTimeout(100); await mark('LMBul'); await pg.keyboard.down('KeyF'); await pg.waitForTimeout(30); await pg.keyboard.up('KeyF'); await pg.waitForTimeout(400); R.aimUL=await take();
// 6 heavy hold 1200ms
await pg.mouse.move(900,360); await pg.waitForTimeout(400); await mark('RMBdown'); await pg.keyboard.down('KeyF'); await pg.waitForTimeout(1200); await mark('RMBup'); await pg.keyboard.up('KeyF'); await pg.waitForTimeout(900); R.heavy=await take();
// 7 special
await G(()=>{const w=__game.world();w.player&&(w.player.ember=100)}); await G(()=>{try{__game.world().player.ember=100}catch(e){}});
await mark('Q'); await pg.keyboard.press('KeyQ'); await pg.waitForTimeout(1200); R.special=await take();
await pg.screenshot({path:OUT+'/after-special.png'});
// 8 enemy windup->damage, godmode off, measure per enemy (stand still)
R.enemy={};
for(const id of ['cinder_husk','slag_spitter','forge_brute','ember_mite']){
  await G(()=>{__game.clear();__game.godmode(false);const w=__game.world();w.player.hp=w.player.maxHp??w.player.hp;});
  await pg.waitForTimeout(300);
  await G((id)=>{const p=__game.player;__game.spawn(id,p.x+(id==='slag_spitter'?150:60),p.y);window.__E=[];const f=()=>{const e=__game.enemies()[0];window.__E.push({gm:__game.timing.gameMs,es:e?.state,hp:__game.player.hp,tel:__game.counts.telegraphs});if(window.__E.length<900)requestAnimationFrame(f)};f()},id);
  await pg.waitForTimeout(id==='forge_brute'?6000:4500);
  if(id==='forge_brute') await pg.screenshot({path:OUT+'/brute.png'});
  R.enemy[id]=await G(()=>window.__E);
  await G(()=>{__game.godmode(true); const w=__game.world(); w.player.hp=w.player.maxHp??100;});
}
// 9 dodge through husk lunges: at windup start press Space toward enemy, 8 trials
R.dodge=[];
for(let t=0;t<8;t++){
  await G(()=>{__game.clear();__game.godmode(false);const w=__game.world();w.player.hp=100;w.player.dashCharges=2;const p=__game.player;__game.spawn('cinder_husk',p.x+70,p.y)});
  await pg.mouse.move(1000,360);
  const ok=await pg.waitForFunction(()=>__game.enemies()[0]?.state==='windup',null,{timeout:5000}).then(()=>1).catch(()=>0);
  const hp0=await G(()=>__game.player.hp);
  await pg.waitForTimeout(150+t*25); await pg.keyboard.press('Space'); await pg.waitForTimeout(900);
  const r=await G(()=>({hp:__game.player.hp,log:(__game.stats&&__game.stats.perfectDodges)}));
  R.dodge.push({wind:ok,delay:150+t*25,hp0,hp1:r.hp,pd:r.log});
}
// 10 waves + fps
await G(()=>{__game.clear();__game.godmode(true);__game.hitboxes(true)});
R.waves=[];
for(const n of [1,2,3]){await G(n=>__game.wave(n),n); const fp=[]; for(let i=0;i<8;i++){ // fight a bit
  await pg.keyboard.down('KeyF');await pg.waitForTimeout(30);await pg.keyboard.up('KeyF');await pg.waitForTimeout(470); fp.push(Object.assign({load:os.loadavg()[0]},await G(()=>({fps:__game.fps,fr:__game.timing.frameMs,n:__game.counts.enemies,tel:__game.counts.telegraphs,hp:__game.player.hp}))));
  if(i==3) await pg.screenshot({path:`${OUT}/wave${n}.png`});}
  R.waves.push({n,fp,stats:await G(()=>__game.stats)});}
await G(()=>{__game.clear();__game.hitboxes(false);for(let i=0;i<20;i++){const p=__game.player;const ids=['cinder_husk','slag_spitter','forge_brute','ember_mite'];__game.spawn(ids[i%4],p.x-120+(i%5)*60,p.y-90+Math.floor(i/5)*50)}});
const f20=[];for(let i=0;i<10;i++){await pg.waitForTimeout(500);f20.push(Object.assign({load:os.loadavg()[0]},await G(()=>({fps:__game.fps,fr:__game.timing.frameMs,n:__game.counts.enemies}))))} R.fps20=f20;
await pg.screenshot({path:OUT+'/20enemies.png'});
// mite chain
await G(()=>{__game.clear();const p=__game.player;for(let i=0;i<6;i++)__game.spawn('ember_mite',p.x+80+i*14,p.y+(i%2)*10)}); await pg.waitForTimeout(300);
await G(()=>{const e=__game.world().enemies()[0]; __game.world().damage?.(e,{amount:999,team:'player'})}).catch(e=>errs.push('mitedmg '+e));
const mc=[];for(let i=0;i<10;i++){await pg.waitForTimeout(100);mc.push(await G(()=>__game.counts.enemies))} R.miteChain=mc;
R.errs=errs; fs.writeFileSync(OUT+'/probe.json',JSON.stringify(R));
await ctx.close(); await b.close(); console.log('done',errs.length);
