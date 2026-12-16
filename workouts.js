// Structured workouts: the starter set, reading workout files (ZWO, ERG, MRC), and the clock that runs a session.
// Nothing here knows about the screen or the trainer, so it can be tested by itself.
//
// A workout is { id, name, about, steps }. A step is { s, a, b, n }: seconds, the power it begins and ends at as a share of
// the rider's FTP (the most they could hold for about an hour), and what to call it. A step marked free has no target.

const min = (m, a, b = a, n = '') => ({ s: Math.round(m * 60), a, b, n });
const sec = (s, a, b = a, n = '') => ({ s, a, b, n });
// so many efforts with a rest between each (and none after the last, where the cool-down or the next block takes over)
const reps = (count, on, off, name = 'Effort') => Array.from({ length: count }, (_, i) => [...(Array.isArray(on) ? on : [on]).map(x => ({ ...x, n: x.n || `${name} ${i + 1} of ${count}` })), ...(i < count - 1 ? [{ ...off, n: off.n || 'Easy' }] : [])]).flat();
const warm = (m = 10, to = 0.75) => min(m, 0.5, to, 'Warm-up'), cool = (m = 5) => min(m, 0.6, 0.45, 'Cool-down');

export const LIBRARY = [
  { id: 'spin-30', name: 'Easy spin', about: 'Half an hour of light pedalling, for the day after something hard.', steps: [min(5, 0.45, 0.55, 'Warm-up'), min(20, 0.55, 0.55, 'Easy'), min(5, 0.55, 0.45, 'Cool-down')] },
  { id: 'endurance-60', name: 'Endurance', about: 'An hour at a pace you could chat at. The bread and butter of getting fitter.', steps: [min(10, 0.5, 0.65, 'Warm-up'), min(15, 0.65, 0.65, 'Steady'), min(10, 0.7, 0.7, 'A little more'), min(10, 0.65, 0.65, 'Steady'), min(10, 0.7, 0.7, 'A little more'), min(5, 0.6, 0.45, 'Cool-down')] },
  { id: 'tempo-45', name: 'Tempo 3 × 8', about: 'Three brisk eight-minute blocks. You will feel it, but never be on the limit.', steps: [warm(8), ...reps(3, min(8, 0.8), min(3, 0.55), 'Tempo'), cool(7)] },
  { id: 'sweet-2x15', name: 'Sweet spot 2 × 15', about: 'Just under your limit, where most of the gain comes for least of the pain.', steps: [warm(), ...reps(2, min(15, 0.9), min(5, 0.55)), cool()] },
  { id: 'sweet-3x12', name: 'Sweet spot 3 × 12', about: 'A step up from 2 × 15: thirty-six minutes of work in an hour.', steps: [warm(), ...reps(3, min(12, 0.9), min(4, 0.55)), cool(6)] },
  { id: 'threshold-4x8', name: 'Threshold 4 × 8', about: 'Right at your limit, in bites small enough to finish.', steps: [warm(12), ...reps(4, min(8, 1), min(4, 0.5)), cool(6)] },
  { id: 'over-unders', name: 'Over-unders 3 × 9', about: 'Two minutes just under your limit, one just over, and round again. Teaches you to recover while still working.', steps: [warm(), ...reps(3, [min(2, 0.95, 0.95, 'Under'), min(1, 1.05, 1.05, 'Over'), min(2, 0.95, 0.95, 'Under'), min(1, 1.05, 1.05, 'Over'), min(2, 0.95, 0.95, 'Under'), min(1, 1.05, 1.05, 'Over')], min(5, 0.5)), cool()] },
  { id: 'vo2-5x3', name: 'Hard threes 5 × 3', about: 'Five three-minute efforts that leave you breathing hard.', steps: [warm(12), ...reps(5, min(3, 1.15), min(3, 0.5)), cool()] },
  { id: 'thirties', name: 'Thirty-thirties', about: 'Thirty seconds hard, thirty easy, ten times over. Then do it again.', steps: [warm(12), ...reps(10, sec(30, 1.2), sec(30, 0.5), 'Hard'), min(5, 0.5, 0.5, 'Easy'), ...reps(10, sec(30, 1.2), sec(30, 0.5), 'Hard'), cool(6)] },
  { id: 'hills-6x1', name: 'Short hills 6 × 1', about: 'Six one-minute climbs, with two minutes to get your breath back after each.', steps: [warm(12), ...reps(6, min(1, 1.3), min(2, 0.5), 'Hill'), cool()] },
  { id: 'openers', name: 'Day-before openers', about: 'A short ride with a few quick efforts, to wake the legs up for tomorrow.', steps: [warm(10, 0.65), ...reps(3, min(1, 1.05), min(3, 0.55)), min(5, 0.6, 0.6, 'Steady'), cool()] },
  { id: 'ramp-test', name: 'Ramp test', about: 'Finds your FTP. It gets harder every minute until you have to stop, which takes about 20 minutes; only the last few are hard.', test: 'ramp', steps: [min(5, 0.5, 0.5, 'Warm-up'), ...Array.from({ length: 30 }, (_, i) => ({ ...min(1, 0.5 + i * 0.06), n: `Step ${i + 1}` }))] }
];

export const length = w => w.steps.reduce((t, x) => t + x.s, 0);
export const peak = w => Math.max(0.5, ...w.steps.filter(x => !x.free).map(x => Math.max(x.a, x.b)));
// which step the clock is in, how far into it, and the target there as a share of FTP (null when riding freely)
export function where(w, t) {
  let from = 0;
  for (let i = 0; i < w.steps.length; i++) { const x = w.steps[i]; if (t < from + x.s) return { i, step: x, from, into: t - from, left: from + x.s - t, share: x.free ? null : x.a + (x.b - x.a) * (t - from) / x.s }; from += x.s; }
  return null;
}
// the colour of an effort, from easy to all out
export const tone = share => share == null ? '#9aa0a6' : share < 0.6 ? '#8fa3b5' : share < 0.76 ? '#6fb3c9' : share < 0.88 ? '#6fd6ae' : share < 0.97 ? '#ffcf8f' : share < 1.06 ? '#ffac5c' : share < 1.21 ? '#f57f57' : '#e2557a';

/* ---------- reading files ---------- */
const tidy = s => String(s || '').replace(/\s+/g, ' ').trim();
const sane = steps => steps.filter(x => x.s > 0 && (x.free || (isFinite(x.a) && isFinite(x.b) && x.a >= 0 && x.b >= 0 && x.a < 10 && x.b < 10)));
function finish(w, file) {
  w.steps = sane(w.steps); if (!w.steps.length) throw new Error('There are no intervals in that file');
  if (length(w) > 12 * 3600) throw new Error('That workout is longer than twelve hours');
  w.name = tidy(w.name).slice(0, 80) || tidy(file.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')) || 'Workout'; w.about = tidy(w.about).slice(0, 400); return w;
}
// Zwift's own format: XML, with power already written as a share of FTP
export function readZWO(text, file = '') {
  const doc = new DOMParser().parseFromString(text.replace(/^﻿/, ''), 'text/xml'), root = doc.querySelector('workout');
  if (!root || doc.querySelector('parsererror')) throw new Error('That does not look like a ZWO workout');
  const get = n => { const e = doc.querySelector(n); return e ? e.textContent : ''; }, w = { name: get('name'), about: get('description'), steps: [], cues: [] }; let at = 0;
  const push = x => { w.steps.push(x); at += x.s; };
  for (const e of root.children) {
    const all = {}; for (const a of e.attributes) all[a.name.toLowerCase()] = a.value;
    const num = (...names) => { for (const n of names) if (all[n] !== undefined && isFinite(+all[n])) return +all[n]; return NaN; }, tag = e.tagName.toLowerCase(), s = Math.round(num('duration')) || 0, from = at;
    const one = num('power', 'powerlow', 'powerhigh'), lo = num('powerlow', 'power'), hi = num('powerhigh', 'power');
    if (tag === 'warmup') push({ s, a: lo, b: hi, n: 'Warm-up' });
    else if (tag === 'cooldown') push({ s, a: Math.max(lo, hi), b: Math.min(lo, hi), n: 'Cool-down' });      // some programs write these the wrong way round; a cool-down always goes down
    else if (tag === 'ramp') push({ s, a: lo, b: hi, n: 'Ramp' });
    else if (tag === 'steadystate') { const p = isFinite(num('power')) ? num('power') : (lo + hi) / 2 || one; push({ s, a: p, b: p, n: '' }); }
    else if (tag === 'intervalst') {
      const n = Math.min(200, Math.round(num('repeat')) || 1), mid = (p, l, h) => isFinite(num(p)) ? num(p) : (num(l) + num(h)) / 2, on = mid('onpower', 'poweronlow', 'poweronhigh'), off = mid('offpower', 'powerofflow', 'poweroffhigh');
      const rest = isFinite(off) ? off : num('poweroffhigh', 'powerofflow');
      for (let i = 0; i < n; i++) { push({ s: Math.round(num('onduration')) || 0, a: on, b: on, n: `Effort ${i + 1} of ${n}` }); push({ s: Math.round(num('offduration')) || 0, a: rest, b: rest, n: 'Easy' }); }
    } else if (tag === 'freeride' || tag === 'maxeffort') push({ s, free: true, n: tag === 'maxeffort' ? 'All out' : 'Free ride' });
    for (const c of e.children) if (/^textevent$/i.test(c.tagName)) { const m = c.getAttribute('message'); if (m) w.cues.push([from + (+c.getAttribute('timeoffset') || 0), tidy(m).slice(0, 140)]); }
  }
  return finish(w, file);
}
// ERG and MRC: a list of minutes and power. MRC is always per cent of FTP. ERG is watts, set against the FTP in the file if it gives one,
// and otherwise against yours, so the watts you ride are the watts in the file.
export function readERG(text, file = '', ftp = 200) {
  const head = /\[COURSE HEADER\]([\s\S]*?)\[END COURSE HEADER\]/i.exec(text), data = /\[COURSE DATA\]([\s\S]*?)\[END COURSE DATA\]/i.exec(text); if (!data) throw new Error('That does not look like an ERG or MRC workout');
  const h = head ? head[1] : '', field = k => { const m = new RegExp('^\\s*' + k + '\\s*=\\s*(.*)$', 'im').exec(h); return m ? tidy(m[1]) : ''; };
  const percent = /MINUTES\s+PERCENT/i.test(h) || (!/MINUTES\s+WATTS/i.test(h) && /\.mrc$/i.test(file)), unit = percent ? 100 : +field('FTP') || ftp, pts = [];
  for (const line of data[1].split(/\r?\n/)) { const m = /^\s*([\d.,]+)\s+([\d.,]+)/.exec(line); if (m) pts.push([parseFloat(m[1].replace(',', '.')) * 60, parseFloat(m[2].replace(',', '.')) / unit]); }
  const w = { name: field('DESCRIPTION') || field('FILE NAME').replace(/\.[^.]+$/, ''), about: '', steps: [], cues: [] };
  for (let i = 1; i < pts.length; i++) { const s = Math.round(pts[i][0]) - Math.round(pts[i - 1][0]); if (s <= 0) continue; const a = pts[i - 1][1], b = pts[i][1], last = w.steps.at(-1); if (last && last.a === last.b && a === b && last.a === a) last.s += s; else w.steps.push({ s, a, b, n: '' }); }
  const cues = /\[COURSE TEXT\]([\s\S]*?)\[END COURSE TEXT\]/i.exec(text); if (cues) for (const line of cues[1].split(/\r?\n/)) { const m = /^\s*(\d+)\s+(.+?)(?:\t+\s*\d+\s*)?$/.exec(line); if (m) w.cues.push([+m[1], tidy(m[2]).slice(0, 140)]); }
  return finish(w, file);
}
export function readWorkout(text, file, ftp) {
  if (text.length > 2e6) throw new Error('That file is too big to be a workout');
  if (/\.zwo$/i.test(file) || /<workout_file/i.test(text)) return readZWO(text, file);
  if (/\.(erg|mrc)$/i.test(file) || /\[COURSE DATA\]/i.test(text)) return readERG(text, file, ftp);
  throw new Error('Open a .zwo, .erg or .mrc file');
}
// a plain name for a step that came without one
export const stepName = x => x.n || (x.free ? 'Free ride' : Math.max(x.a, x.b) < 0.62 ? 'Easy' : Math.max(x.a, x.b) < 0.76 ? 'Steady' : 'Effort');

/* ---------- how it went ---------- */
// Each interval's average power and heart rate, from what was recorded each second: [step, watts, bpm or 0, target watts or null]
export function results(w, log) {
  const by = new Map(); for (const [i, p, hr, want] of log) { const r = by.get(i) || { i, s: 0, p: 0, hr: 0, hn: 0, top: 0, want: 0, wn: 0 }; r.s++; r.p += p; if (hr) { r.hr += hr; r.hn++; r.top = Math.max(r.top, hr); } if (want != null) { r.want += want; r.wn++; } by.set(i, r); }
  return [...by.values()].sort((a, b) => a.i - b.i).map(r => ({ i: r.i, name: stepName(w.steps[r.i]), hard: !w.steps[r.i].free && Math.max(w.steps[r.i].a, w.steps[r.i].b) >= 0.76 && !/^(Warm-up|Cool-down)$/.test(w.steps[r.i].n), secs: r.s, watts: Math.round(r.p / r.s), want: r.wn ? Math.round(r.want / r.wn) : null, hr: r.hn ? Math.round(r.hr / r.hn) : 0, top: r.top }));
}
// the ramp test: FTP is taken as three quarters of the best minute
export function rampFTP(log) { let best = 0, sum = 0; const p = log.map(x => x[1]); for (let i = 0; i < p.length; i++) { sum += p[i]; if (i >= 60) sum -= p[i - 60]; if (i >= 59) best = Math.max(best, sum / 60); } return best ? Math.round(best * 0.75) : 0; }
