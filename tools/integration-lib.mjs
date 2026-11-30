// Shared Playwright helpers for integration tools (HMR client stubbed so concurrent edits don't reload the page).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
export const { chromium } = createRequire(import.meta.url)('playwright');
export async function startVite(port) {
  const v = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 4000));
  return v;
}
export async function openPage(port, query) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: process.env.VIDEO ? { dir: 'captures/integration/video', size: { width: 1280, height: 720 } } : undefined });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // other agents edit the tree concurrently: stub the Vite HMR client so their saves don't reload the page mid-run
  await page.route('**/@vite/client*', (route) => route.fulfill({ contentType: 'application/javascript', body:
    'export const createHotContext=()=>({accept(){},acceptExports(){},dispose(){},prune(){},on(){},off(){},send(){},invalidate(){},decline(){},data:{}});export const updateStyle=(id,c)=>{const s=document.createElement("style");s.textContent=c;document.head.appendChild(s)};export const removeStyle=()=>{};export const injectQuery=(u)=>u;export class ErrorOverlay{}' }));
  await page.goto(`http://localhost:${port}/?${query}`);
  return { browser, page, errors };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function waitScene(page, id, ms = 30000) {
  await page.waitForFunction((id) => window.__game && window.__game.scene === id && (id === 'title' || typeof window.__game.interactables === 'function'), id, { timeout: ms });
}
