// Real Chrome frame rate and screenshots of the stage. usage: node test/stage-fps.mjs <url> <outdir>
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const [url, out] = process.argv.slice(2), sl = t => new Promise(r => setTimeout(r, t)); fs.mkdirSync(out, { recursive: true });
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + path.join(out, 'prof'), '--window-size=1280,720', 'about:blank']);
let w = ''; ch.stderr.on('data', d => { w ||= /ws:\/\/\S+/.exec(d)?.[0] ?? ''; }); while (!w) await sl(50);
const t = (await (await fetch(`http://${new URL(w).host}/json`)).json()).find(x => x.type === 'page'), s = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => s.onopen = r);
let id = 0; const p = new Map(); s.onmessage = e => { const m = JSON.parse(e.data); if (m.id) p.get(m.id)(m.result); else if (m.method === 'Runtime.exceptionThrown' || m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) console.log('PAGE', JSON.stringify(m.params).slice(0, 400)); };
const c = (method, params = {}) => new Promise(r => { p.set(++id, r); s.send(JSON.stringify({ id, method, params })); }), ev = async x => (await c('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
await c('Runtime.enable'); await c('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }); await c('Page.navigate', { url }); await sl(5000);
const X = 'cough spill chips story sneeze faint rules sleeve cool lights mirror decoy ghost alarm lawyer whiskey cigar friend espresso shades parrot mustache steak'.split(' ').map(x => ['x-' + x, 1250]);
for (const [k, wait] of [['look', 2500], ['swap', 800], ['sleeve', 800], ['stake', 1800], ['pull2', 2000], ['win', 2400], ...X]) { await ev(`go('${k}')`); await sl(wait); const r = await c('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); fs.writeFileSync(path.join(out, k + '.jpg'), Buffer.from(r.data, 'base64')); }
console.log('fps', await ev(`new Promise(r=>{let n=0,t=performance.now();const f=()=>++n<120?requestAnimationFrame(f):r(Math.round(120000/(performance.now()-t)));f()})`), 'quality steps', await ev('sc.level'));
ch.kill(); process.exit(0);
