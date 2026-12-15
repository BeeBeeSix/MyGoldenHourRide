// Carves a mountain the way rivers do, and saves it as assets/alp.bin for the alpine pass.
// The rock rises a little each step; rain runs downhill and the streams cut in, more where more water gathers; slopes that get
// too steep fall away. After a few hundred steps that leaves real ridges, gullies and faces. Run: node tools/make-mountain.mjs [seed]
// The file is 512 x 512 heights (16 bit, 0 to 65535 for 0 to the summit), then 512 x 512 bytes: 128 is an even slope, more is a gully, less a ridge.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
const SEED = +(process.argv[2] || 12), SIZE = 5600;
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7 + SEED * 17.3) * 43758.5453; return n - Math.floor(n); };
const mix = (a, b, t) => a + (b - a) * t;
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
const fbm = (x, y, o) => { let s = 0, a = .5, n = 0; for (let k = 0; k < o; k++) { s += a * vn(x, y); n += a; a *= .5; x = x * 2.03 + 9.1; y = y * 2.03 + 3.7; } return s / n; };

const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
function carve(h, N, steps) {
  const dx = SIZE / N, n = N * N, U = new Float32Array(n), tal = new Float32Array(n), K = new Float32Array(n);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * 2 - 1, v = y / N * 2 - 1, w = (fbm(u * 2.2 + 5, v * 2.2 + 8, 3) - .5) * .5, r = Math.hypot(u * 1.0 + w, v * 1.0 - w), i = y * N + x;
    const horn = Math.exp(-((u + .02) ** 2 + (v - .04) ** 2) / .022);
    U[i] = Math.max(.03, 1 - r * 1.02) * (.6 + .8 * fbm(u * 3 + 1, v * 3, 3)) + horn * 1.5;
    tal[i] = .5 + 1.5 * fbm(u * 11 + 20, v * 11, 5) ** 1.6 + horn * .5;                       // how steep the rock can stand: bands of hard and soft
    K[i] = .017 * (.6 + .8 * fbm(u * 9, v * 9 + 30, 3));
  }
  const rec = new Int32Array(n), order = new Int32Array(n), A = new Float32Array(n), done = new Uint8Array(n), hk = new Float64Array(n + 8), hv = new Int32Array(n + 8);
  for (let s = 0; s < steps; s++) {
    // flood inward from the edges, lowest first: every spot learns which way its water leaves, with no trapped lakes
    let hn = 0, on = 0; done.fill(0);
    const push = (k, v) => { let i = hn++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
    const pop = () => { const r = hv[0], k = hk[--hn], v = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; return r; };
    for (let i = 0; i < N; i++) for (const c of [i, (N - 1) * N + i, i * N, i * N + N - 1]) if (!done[c]) { done[c] = 1; rec[c] = c; h[c] = 0; push(0, c); }
    while (hn) { const c = pop(); order[on++] = c; const x = c % N, y = (c / N) | 0;
      for (let k = 0; k < 8; k++) { const a = x + DX[k], b = y + DY[k]; if (a < 0 || b < 0 || a >= N || b >= N) continue; const q = b * N + a; if (done[q]) continue; done[q] = 1; rec[q] = c; h[q] = Math.max(h[q], h[c] + 1e-3); push(h[q], q); } }
    for (let i = 0; i < n; i++) if (rec[i] !== i) { const x = i % N, y = (i / N) | 0; let b = rec[i], bs = 0;       // steepest way down
      for (let k = 0; k < 8; k++) { const q = (y + DY[k]) * N + x + DX[k], sl = (h[i] - h[q]) / (k & 1 ? 1.4142 : 1); if (sl > bs) { bs = sl; b = q; } } rec[i] = b; }
    A.fill(dx * dx); for (let k = n - 1; k >= 0; k--) { const i = order[k]; if (rec[i] !== i) A[rec[i]] += A[i]; }
    const lift = 16;
    for (let k = 0; k < n; k++) { const i = order[k], r = rec[i]; if (r === i) continue; const d = dx * (Math.abs(i - r) === 1 || Math.abs(i - r) === N ? 1 : 1.4142), f = K[i] * lift * A[i] ** .41 / d;
      h[i] = Math.min((h[i] + U[i] * lift + f * h[r]) / (1 + f), h[r] + tal[i] * d); }
  }
  return h;
}
const up = (h, N) => { const M = N * 2, o = new Float32Array(M * M); for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const fx = Math.min(N - 1.001, x / 2), fy = Math.min(N - 1.001, y / 2), i = fx | 0, j = fy | 0, u = fx - i, v = fy - j;
  o[y * M + x] = mix(mix(h[j * N + i], h[j * N + i + 1], u), mix(h[j * N + N + i], h[j * N + N + i + 1], u), v) + (hash(x, y) - .5) * 5; } return o; };
let N = 128, h = new Float32Array(N * N); for (let i = 0; i < h.length; i++) h[i] = hash(i % N, (i / N) | 0) * 20;
h = carve(h, N, 260); h = up(h, N); N *= 2; h = carve(h, N, 90); h = up(h, N); N *= 2; h = carve(h, N, 45);
// soften the one-cell stair steps, keep the ridges
const blur = (a, p) => { for (let k = 0; k < p; k++) { const o = Float32Array.from(a); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; o[i] = (a[i] * 4 + (a[i - 1] + a[i + 1] + a[i - N] + a[i + N]) * 2 + a[i - N - 1] + a[i - N + 1] + a[i + N - 1] + a[i + N + 1]) / 16; } a = o; } return a; };
h = blur(h, 2);
let top = 0, ti = 0; for (let i = 0; i < h.length; i++) if (h[i] > top) { top = h[i]; ti = i; }
const b1 = blur(h, 3), b2 = blur(h, 14), H = new Uint16Array(N * N), C = new Uint8Array(N * N), dx = SIZE / N;
for (let i = 0; i < h.length; i++) { H[i] = Math.round(h[i] / top * 65535); C[i] = Math.max(0, Math.min(255, 128 + (b1[i] - h[i]) * 5 + (b2[i] - b1[i]) * 2)); }
writeFileSync('assets/alp.bin', Buffer.concat([Buffer.from(H.buffer), Buffer.from(C.buffer)]));
console.log('summit', top.toFixed(0), 'at', ti % N, (ti / N) | 0, 'cell', dx.toFixed(1));
if (process.argv[3]) { // a shaded picture from above, to look at
  const row = Buffer.alloc(N * (N + 1)); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x, gx = (h[i + 1] - h[i - 1]) / 2 / dx, gy = (h[i + N] - h[i - N]) / 2 / dx; row[y * (N + 1) + x + 1] = Math.max(0, Math.min(255, 255 * (-gx * -.6 + -gy * -.6 + .55) / Math.hypot(gx, gy, 1))); }
  const crcT = [...Array(256)].map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); }, hd = Buffer.alloc(13); hd.writeUInt32BE(N, 0); hd.writeUInt32BE(N, 4); hd[8] = 8;
  writeFileSync(process.argv[3], Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', deflateSync(row)), ch('IEND', Buffer.alloc(0))]));
}
