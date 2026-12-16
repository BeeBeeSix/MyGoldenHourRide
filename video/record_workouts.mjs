// Records the whole screen (numbers and panels included) for the workouts film (build_workouts.py). record.mjs takes only the scenery from the
// canvas; this takes what Chrome actually shows, frame by frame with its own time stamps, and the ride's sound beside it.
// A pretend trainer and heart rate strap do the riding (tools/pretend-trainer.js). Needs the local server on port 8793.
// Each shot is ridden twice: once at normal speed for its sound, and once with the page's clock slowed down for its picture, so that Chrome has
// time to draw every frame and the film is smooth.
//   node video/record_workouts.mjs          every clip
//   node video/record_workouts.mjs pick     just that one
import { createRequire } from 'module'; import fs from 'fs'; import { execFileSync } from 'child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || process.env.HOME + '/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const OUT = decodeURIComponent(new URL('./raw/', import.meta.url).pathname), ASSETS = decodeURIComponent(new URL('./workouts/assets/', import.meta.url).pathname), only = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const FTP = 250, SLOW = 0.4;

async function clip(name, secs, query, setup, act) {
  if (only.length && !only.includes(name)) return;
  await take(name, secs, query, setup, act, false); await take(name, secs, query, setup, act, true);
}
async function take(name, secs, query, setup, act, picture) {
  const rate = picture ? SLOW : 1, real = secs / rate;
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 }), dir = OUT + 'wk-' + name + '/';
  const sound = dir + 'sound.webm'; if (!picture) fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  await ctx.addInitScript(ftp => { try { localStorage.setItem('golden-hour-ride-welcomed', '1'); localStorage.setItem('golden-hour-ride-ftp', ftp); const all = {}; for (const c of ['alpine-winter', 'alpine-pass', 'lakeside', 'coast', 'seasons', 'christmas-2026']) all[c] = 'done'; localStorage.setItem('golden-hour-ride-courses', JSON.stringify(all)); } catch (e) {}
    const connect = AudioNode.prototype.connect; AudioNode.prototype.connect = function (dest, ...rest) { const out = connect.call(this, dest, ...rest); if (dest instanceof AudioDestinationNode) { const ac = this.context; ac.__rec = ac.__rec || ac.createMediaStreamDestination(); connect.call(this, ac.__rec, ...rest); } return out; }; }, String(FTP));
  if (picture) await ctx.addInitScript(rate => { window.__rate = 1; const now = performance.now.bind(performance), day = Date.now.bind(Date), raf = requestAnimationFrame.bind(window), so = setTimeout.bind(window), si = setInterval.bind(window); let a = 0, b = 0, da = 0, db = 0;
    const vnow = () => b + (now() - a) * window.__rate, vday = () => db + (day() - da) * window.__rate; performance.now = vnow; Date.now = vday; db = da = day(); b = a = now(); window.requestAnimationFrame = f => raf(() => f(vnow())); window.setTimeout = (f, ms = 0, ...r) => so(f, ms / window.__rate, ...r); window.setInterval = (f, ms, ...r) => { if (ms < 100) return si(f, ms, ...r); let id = { on: true }; const go = () => { if (!id.on) return; f(...r); so(go, ms / window.__rate); }; so(go, ms / window.__rate); const n = 1e9 + (window.__ids = (window.__ids || 0) + 1); (window.__iv ||= {})[n] = id; return n; };
    const ci = clearInterval.bind(window); window.clearInterval = n => { if (window.__iv && window.__iv[n]) window.__iv[n].on = false; else ci(n); }; window.__slow = r => { b = vnow(); a = now(); db = vday(); da = day(); window.__rate = r; }; }, SLOW);
  const p = await ctx.newPage(); p.on('pageerror', e => console.log(name, 'page error', e.message)); await p.exposeFunction('saveChunk', b64 => { fs.appendFileSync(sound, Buffer.from(b64, 'base64')); });
  await p.goto('http://localhost:8793/' + query); await p.waitForFunction(() => window.ride && document.getElementById('loading')?.classList.contains('hint'), null, { timeout: 120000 }); await p.mouse.click(640, 300); await p.waitForFunction(() => window.ride.audio().audio && !document.getElementById('loading'), null, { timeout: 20000 }).catch(() => {});
  if (query.includes('pretend')) await p.waitForFunction(() => window.pretend && ride.bike.point && ride.hr(), null, { timeout: 20000 });
  // a pointer to film, since headless Chrome draws none
  await p.evaluate(() => { const c = document.createElement('div'); c.id = 'ptr'; c.style.cssText = 'position:fixed;left:0;top:0;z-index:99;pointer-events:none;width:26px;height:26px;opacity:0;transition:opacity .25s'; c.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26"><path d="M4 2v18.5l5-4.6 3.2 7.2 3.3-1.5-3.2-7 6.8-.5z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>'; document.body.append(c); let at = [900, 420];
    window.glide = (sel, ms, click) => new Promise(done => { const el = document.querySelector(sel), r = el.getBoundingClientRect(), to = [r.left + r.width * 0.55, r.top + r.height * 0.6], from = at, t0 = performance.now(); c.style.opacity = 1; const f = () => { const u = Math.min(1, (performance.now() - t0) / ms), k = u * u * (3 - 2 * u); at = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]; c.style.transform = `translate(${at[0]}px,${at[1]}px)`; if (u < 1) requestAnimationFrame(f); else { if (click) el.click(); done(); } }; f(); }); window.ptrOff = () => { c.style.opacity = 0; }; });
  // a stretch of workout already ridden, as the pretend rider would have ridden it: power close to the target, heart rate climbing after it and drifting up
  await p.evaluate(ftp => { window.ridden = (id, upto) => { const r = window.ride, w = r.WK.LIBRARY.find(x => x.id === id), o = r.wo; r.workStart(w); let hr = 96, d = 0, pw = 100; const T = Date.now() - upto * 1000; r.track = []; let work = 0, climb = 0;
    for (let s = 0; s < upto; s++) { const x = r.WK.where(w, s); if (!x) break; const want = x.share * ftp; pw += (want - pw) * 0.5; const now = pw + Math.sin(s * 1.7) * 3 + Math.sin(s * 0.31) * 3; hr += (72 + now / ftp * 92 + s / 600 - hr) / 42; const v = 5.2 + now / 60; d += v; work += now; climb += 0.11; o.log.push([x.i, now, Math.round(hr), want]); o.trace.push([s, now]); r.track.push([T + s * 1000, 0, 0, 0, d, v, now, Math.round(hr), 88, x.i]); }
    o.t = upto; o.i = r.WK.where(w, upto)?.i ?? w.steps.length - 1; o.give = 1; o.lastLog = upto; r.dist = d; r.time = upto; r.work = work; r.climb = climb; r.sampled = upto; window.pretend.bpm = hr; window.pretend.watts = pw; }; }, FTP);
  await p.evaluate(setup); await p.waitForTimeout(1800); if (picture) await p.evaluate(r => __slow(r), SLOW);
  const cdp = await ctx.newCDPSession(p), frames = []; let n = 0;
  cdp.on('Page.screencastFrame', f => { const file = `f${String(n++).padStart(5, '0')}.jpg`; frames.push([f.metadata.timestamp, file]); fs.writeFile(dir + file, Buffer.from(f.data, 'base64'), () => {}); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  if (picture) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  const t0 = Date.now() / 1000; if (!picture) await p.evaluate(secs => new Promise(go => { const ac = window.ride.audio().audio.ac, mr = new MediaRecorder(ac.__rec.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 }); let chain = Promise.resolve();
    mr.ondataavailable = e => { if (!e.data.size) return; chain = chain.then(async () => { const u = new Uint8Array(await e.data.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); await window.saveChunk(btoa(s)); }); };
    mr.onstop = () => { window.__done = chain.then(() => new Promise(r => setTimeout(r, 200))); }; mr.onstart = () => go(Date.now() / 1000); mr.start(500); setTimeout(() => mr.stop(), secs * 1000); }), secs);
  if (act) p.evaluate(act).catch(e => console.log(name, e.message)); await p.waitForTimeout(real * 1000 + 700); if (picture) await cdp.send('Page.stopScreencast'); else await p.evaluate(() => window.__done); await ctx.close(); if (!picture) return;
  const began = t0;
  const use = frames.filter(f => f[0] >= began - 0.05 && f[0] <= began + real); let list = ''; use.forEach(([t, f], i) => { const next = i + 1 < use.length ? use[i + 1][0]   : began + real; list += `file '${f}'\nduration ${Math.max(0.0005, (next - (i ? t : began)) * rate).toFixed(5)}\n`; }); fs.writeFileSync(dir + 'list.txt', list + `file '${use.at(-1)[1]}'\n`);
  const gaps = use.slice(1).map((f, i) => f[0] - use[i][0]).sort((x, y) => x - y); console.log(name, secs + ' s', 'frames/s', (use.length / secs).toFixed(1), 'worst gaps ms', gaps.slice(-3).map(g => Math.round(g * 1000 * rate)).join(' '));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', dir + 'list.txt', '-i', sound, '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-g', '15', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', String(secs), ASSETS + name + '.mp4']);
  fs.rmSync(dir, { recursive: true, force: true });
}

// 1. The road, before anything else is on it
await clip('open', 7, '?theme=lakeside', () => { ride.say('hide'); ride.target = ride.power = 230; ride.v = 8.5; ride.s = 300; });
// 2. Choosing a workout
await clip('pick', 9, '?theme=alpine-pass&trainer=pretend', () => { ride.s = 420; ride.v = 6; }, async () => { const w = ms => new Promise(r => setTimeout(r, ms)); await w(2100); await glide('#workbtn', 900, true); await w(650); await glide('#wk-list .card:nth-child(5)', 750); await w(120); await glide('#wk-list .card:nth-child(4)', 450, true); await w(800); await glide('#wk-go', 700, true); await w(250); ptrOff(); });
// 3. The countdown, and the trainer taking over
await clip('effort', 10, '?theme=lakeside&trainer=pretend', () => { ride.s = 900; ride.v = 8; ridden('sweet-2x15', 591); });
// 4. The legs go, and it eases off
await clip('ease', 15, '?theme=alpine-pass&trainer=pretend', () => { ride.s = 1230; ride.v = 5; ridden('sweet-2x15', 2040); }, async () => { pretend.legs = 0.42; await new Promise(r => setTimeout(r, 4600)); pretend.legs = 1; });
// 5. Heart rate, in the village
await clip('heart', 8, '?theme=alpine-winter&trainer=pretend', () => { ride.s = 7480; ride.v = 6; ridden('threshold-4x8', 1135); });
// 6. How it went
await clip('done', 8, '?theme=alpine-winter&trainer=pretend', () => { ride.s = 3770; ride.v = 4; ridden('sweet-2x15', 2997); }, async () => { await new Promise(r => setTimeout(r, 1500)); ride.wo.t = 3001; await new Promise(r => setTimeout(r, 300)); ride.say('stop'); });
// 7. And out
await clip('end', 9, '?theme=alpine-winter', () => { ride.say('hide'); ride.target = ride.power = 200; ride.v = 6; ride.s = 7050; });
await b.close();
