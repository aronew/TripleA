import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
const OUT='captures/engine/critic-rerun'; const R={}; const errs=[];
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
async function fresh(video){const ctx=await b.newContext({viewport:{width:1280,height:720},...(video?{recordVideo:{dir:OUT+'/v2',size:{width:1280,height:720}}}:{})});
 const pg=await ctx.newPage(); pg.on('pageerror',e=>errs.push('pageerror '+e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 await pg.goto('http://localhost:5101/?scene=lab'); await pg.waitForFunction(()=>window.__game&&window.__game.player); await pg.waitForTimeout(1200); await pg.mouse.move(900,360); return {ctx,pg};}
const rec=`window.__E=[];const f=()=>{const g=__game;const p=g.player;window.__E.push({gm:Math.round(g.timing.gameMs),es:g.enemies().map(e=>e.state[0]).join(''),hp:p.hp,ps:p.state,inv:p.inv,tel:g.counts.telegraphs,hb:g.counts.hitboxes,pd:g.stats.perfectDodges,st:JSON.stringify(g.world().player.statuses??'')?.slice(0,40)});if(window.__E.length<1500)requestAnimationFrame(f)};f();`;
const comp=E=>{let o=[],l='';for(const e of E){const k=`${e.es} hp${e.hp} ${e.ps}${e.inv?'*':''} t${e.tel} pd${e.pd}`;if(k!==l){o.push(k+'@'+e.gm);l=k}}return o};
// A: enemy alone, player idle (no godmode), each on fresh page
for(const id of ['cinder_husk','slag_spitter','forge_brute','ember_mite']){
  const {ctx,pg}=await fresh(false);
  await pg.evaluate(([id,rec])=>{const p=__game.player;__game.spawn(id,p.x+(id==='slag_spitter'?150:55),p.y);eval(rec)},[id,rec]);
  await pg.waitForTimeout(7000); R['solo_'+id]=comp(await pg.evaluate(()=>window.__E)); await ctx.close();}
// B: dodge through husk & brute attacks: dash TOWARD/through enemy at windup+X
R.dodge=[];
for(const id of ['cinder_husk','forge_brute','ember_mite']) for(const off of [-150,-80,-30,0,40]){
  const {ctx,pg}=await fresh(id==='forge_brute'&&off===-80);
  await pg.evaluate(([id])=>{const p=__game.player;__game.spawn(id,p.x+(id==='forge_brute'?45:50),p.y)},[id]);
  await pg.evaluate(rec);
  await pg.waitForFunction(()=>__game.enemies()[0]?.state==='windup',null,{timeout:6000,polling:'raf'}).catch(()=>{});
  const w0=await pg.evaluate(()=>__game.timing.gameMs);
  const W={cinder_husk:380,forge_brute:700,ember_mite:520}[id];
  await pg.waitForTimeout(Math.max(0,W+off-60));
  await pg.keyboard.press('Space'); await pg.waitForTimeout(1200);
  const E=await pg.evaluate(()=>window.__E); const hp=E.at(-1).hp;
  R.dodge.push({id,off,w0:Math.round(w0),hpEnd:hp,pd:E.at(-1).pd,trace:comp(E).filter(s=>true).slice(0,25)});
  await ctx.close();}
// C: tunnelling: dash into walls repeatedly in 4 dirs, check position validity
{const {ctx,pg}=await fresh(true); R.wall=[];
 for(const [k,mx,my] of [['KeyA',300,360],['KeyW',640,100],['KeyD',1100,360],['KeyS',640,650]]){
  await pg.mouse.move(mx,my); await pg.keyboard.down(k);
  for(let i=0;i<8;i++){await pg.keyboard.press('Space');await pg.waitForTimeout(260);}
  await pg.keyboard.up(k); R.wall.push(await pg.evaluate(()=>{const p=__game.player;const w=__game.world();let solid=null;try{solid=w.grid.solidAt?w.grid.solidAt(p.x,p.y):(w.grid.isSolid?w.grid.isSolid(p.x,p.y):'?')}catch(e){solid='err'}return {x:Math.round(p.x),y:Math.round(p.y),hp:p.hp,solid}}));
  await pg.screenshot({path:`${OUT}/wall-${k}.png`});}
 await ctx.close();}
R.errs=errs; fs.writeFileSync(OUT+'/probe2.json',JSON.stringify(R,null,1)); await b.close(); console.log('ok');
