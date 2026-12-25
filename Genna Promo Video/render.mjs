// Renders the film to genna-promo.mp4 (1080 x 1920, 60 fps).
// It also makes the app's own files in Merchant Lite App/assets/genna: a light
// copy of the video and the still picture for the home banner.
// Needs Node 22+, Chrome, ffmpeg and Python with numpy. Run:  node render.mjs
import { spawn, execFileSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
const HERE = import.meta.dirname, FPS = 60, WORKERS = +process.env.WORKERS || Math.max(2, Math.min(4, Math.floor(os.freemem() / 1e9))), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'genna-'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/index.html?render`, sleep = ms => new Promise(r => setTimeout(r, ms));
async function browser(n) {
  const dir = path.join(TMP, 'chrome' + n), p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', base], { stdio: 'ignore' }); process.on('exit', () => p.kill());
  let port, tab; for (let i = 0; i < 100 && !tab; i++) { await sleep(150); try { port = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page' && x.url.includes('render')); } catch { } }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const wait = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data), w = wait.get(m.id); if (w) { wait.delete(m.id); w(m); } };
  const send = (method, params) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async s => { const m = await Promise.race([send('Runtime.evaluate', { expression: s, awaitPromise: true, returnByValue: true }), sleep(30000).then(() => ({ error: 'no answer for 30 s' }))]); if (m.error || m.result.exceptionDetails) throw new Error(JSON.stringify(m.error || m.result.exceptionDetails)); return m.result.result.value; };
  for (let i = 1; i < 100 && !(await ev('!!window.ready')); i++) { await sleep(100); if (i % 25 === 0) { await send('Page.navigate', { url: base }); await sleep(400); } } await ev('window.ready'); return { ev, close: async () => { await Promise.race([send('Browser.close'), sleep(800)]); p.kill(); await sleep(300); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { } } };
}
const t0 = Date.now(); process.on('uncaughtException', e => { console.error(e); process.exit(1); }); let frames = 0, next = 0;
await Promise.all([...Array(WORKERS)].map(async (_, n) => {
  let done = 0, b = await browser(n); frames = Math.round(await b.ev('FILM.DUR') * FPS);
  while (next < frames) { const i = next++; let d; if (++done % 120 === 0) { await b.close(); b = await browser(n + '-' + i); } // a fresh browser gives its memory back
   
    /* a browser that freezes is replaced, and the frame drawn again */
    for (let k = 1; !d; k++) try { d = await b.ev(`FILM.frame(g,${i / FPS}),c.toDataURL('image/jpeg',.95)`); } catch (e) { if (k > 2) throw e; console.log('frame', i, 'again:', e.message); await b.close(); b = await browser(n + '-' + i + '-' + k); }
    fs.writeFileSync(path.join(TMP, String(i).padStart(5, '0') + '.jpg'), Buffer.from(d.slice(23), 'base64')); }
  if (n === 0) fs.writeFileSync(path.join(TMP, 'banner.png'), Buffer.from((await b.ev(`FILM.banner(g),(o=>(o.width=1080,o.height=FILM.BAN.h,o.getContext('2d').drawImage(c,0,-FILM.BAN.y),o.toDataURL('image/png')))(document.createElement('canvas'))`)).slice(22), 'base64'));
  await b.close();
}));
srv.close(); console.log(WORKERS, 'browsers,', frames, 'frames in', (Date.now() - t0) / 1000, 's');
const BT709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart'];
const out = path.join(HERE, '../Merchant Lite App/assets/genna'), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' }); fs.mkdirSync(out, { recursive: true });
execFileSync('python', [path.join(HERE, 'sound.py'), path.join(TMP, 'sound.wav')], { stdio: 'inherit' });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', FPS, '-i', path.join(TMP, '%05d.jpg'), '-i', path.join(TMP, 'sound.wav'), '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11', '-ar', '48000', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', ...BT709, '-c:a', 'aac', '-b:a', '192k', '-shortest', path.join(HERE, 'genna-promo.mp4')], { stdio: 'inherit' });
ff(['-i', path.join(HERE, 'genna-promo.mp4'), '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'animation', '-crf', '29', '-maxrate', '1100k', '-bufsize', '1100k', '-vf', 'fps=30,scale=720:1280:flags=lanczos', ...BT709, '-c:a', 'aac', '-b:a', '80k', path.join(out, 'genna-promo.mp4')]);
// the first frame, shown until the video plays
ff(['-i', path.join(HERE, 'genna-promo.mp4'), '-frames:v', '1', '-vf', 'scale=720:1280', '-q:v', '5', path.join(out, 'genna-poster.jpg')]);
ff(['-i', path.join(TMP, 'banner.png'), '-vf', 'scale=942:534:flags=lanczos', '-q:v', '3', path.join(out, 'genna-banner.jpg')]);
try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { } console.log('done'); process.exit(0);
