// NOTE (engine, wave 2): melee moved to F (LMB now fires the gun); clicks below were remapped to KeyF so M1 melee probes stay valid.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
const OUT='captures/engine/critic-rerun'; const R={dodge:[]};
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
async function fresh(video){const ctx=await b.newContext({viewport:{width:1280,height:720},...(video?{recordVideo:{dir:OUT+'/'+video,size:{width:1280,height:720}}}:{})});
 const pg=await ctx.newPage(); await pg.goto('http://localhost:5101/?scene=lab'); await pg.waitForFunction(()=>window.__game&&window.__game.player); await pg.waitForTimeout(1200); await pg.mouse.move(900,360); return {ctx,pg};}
for(const dist of [45,62]) for(const pre of [250,150,80,30]){
  const {ctx,pg}=await fresh(null);
  await pg.evaluate(d=>{const p=__game.player;__game.spawn('forge_brute',p.x+d,p.y)},dist);
  await pg.waitForFunction(()=>__game.enemies()[0]?.state==='windup',null,{timeout:6000,polling:'raf'}).catch(()=>{});
  const atk=await pg.evaluate(()=>{const e=__game.world().enemies()[0];return e.atk?.id??e.attack?.id??e.cur?.id??Object.keys(e).filter(k=>/atk|attack/i.test(k)).map(k=>k+':'+(e[k]?.id))});
  const W=dist<50?550:700; await pg.waitForTimeout(Math.max(0,W-pre-40)); const t0=await pg.evaluate(()=>[__game.player.state,__game.enemies()[0].state]);
  await pg.keyboard.press('Space'); await pg.waitForTimeout(1300);
  R.dodge.push({dist,pre,atk,t0,hp:await pg.evaluate(()=>__game.player.hp),pd:await pg.evaluate(()=>__game.stats.perfectDodges)});
  await ctx.close();}
// slow-mo impact video
{const {ctx,pg}=await fresh('slow');
 await pg.evaluate(()=>{__game.godmode(true);const p=__game.player;__game.spawn('cinder_husk',p.x+34,p.y);__game.spawn('forge_brute',p.x+40,p.y+60)});
 await pg.waitForTimeout(300); await pg.evaluate(()=>__game.timeScale(0.25));
 for(let i=0;i<3;i++){await pg.keyboard.down('KeyF');await pg.waitForTimeout(40);await pg.keyboard.up('KeyF');await pg.waitForTimeout(1100);}
 await pg.waitForTimeout(1500); await pg.mouse.move(800,560);
 await pg.keyboard.down('KeyF'); await pg.waitForTimeout(4000); await pg.keyboard.up('KeyF'); await pg.waitForTimeout(3000);
 await pg.evaluate(()=>{__game.world().player.ember=100}); await pg.keyboard.press('KeyQ'); await pg.waitForTimeout(3000);
 await ctx.close();}
fs.writeFileSync(OUT+'/probe3.json',JSON.stringify(R,null,1)); await b.close(); console.log(JSON.stringify(R.dodge));
