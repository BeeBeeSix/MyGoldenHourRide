// A pretend smart trainer and heart rate strap, for testing without a bike: open the ride with ?trainer=pretend.
// They speak the same Bluetooth messages real ones do, so the ride cannot tell the difference. Never published.
// window.pretend.legs (0 to 1) is how strong the rider feels: turn it down to see the trainer ease off. .stop = true stops pedalling.
const u16 = n => [n & 255, (n >> 8) & 255];
class Ch extends EventTarget { constructor(write, read) { super(); this.w = write; this.r = read; } async startNotifications() { return this; } async readValue() { return new DataView(Uint8Array.from(this.r()).buffer); }
  async writeValueWithResponse(v) { const b = v instanceof DataView ? new Uint8Array(v.buffer) : new Uint8Array(v); this.w && this.w(b); }
say(bytes) { this.value = new DataView(Uint8Array.from(bytes).buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); } }
const device = (id, name, services) => { const d = new EventTarget(); Object.assign(d, { id, name }); const server = { connected: false, getPrimaryService: async s => { const c = services[s]; if (!c) throw new Error('no service ' + s); return { getCharacteristic: async k => { if (!c[k]) throw new Error('no characteristic ' + k); return c[k]; } }; }, disconnect() { if (!server.connected) return; server.connected = false; d.dispatchEvent(new Event('gattserverdisconnected')); } };
  d.gatt = Object.assign(server, { connect: async () => { server.connected = true; return server; } }); return d; };
export function pretend(opts = {}) {
  const me = { legs: 1, stop: false, natural: 190, watts: 0, cad: 0, bpm: 92, mode: 'sim', target: 0, grade: 0, log: [], erg: opts.erg !== false };
  const point = new Ch(b => { me.log.push([...b]); const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let ok = 1; if (b[0] === 0x11) { me.mode = 'sim'; me.grade = dv.getInt16(3, true) / 100; } else if (b[0] === 0x05) { if (me.erg) { me.mode = 'erg'; me.target = dv.getInt16(1, true); } else ok = 2; } setTimeout(() => point.say([0x80, b[0], ok]), 20); });
  const power = new Ch(), bikeData = new Ch(), feature = new Ch(null, () => [0, 0, 0, 0, ...(me.erg ? [0x08, 0x20] : [0x00, 0x20]), 0, 0]), heart = new Ch();
  let revs = 0, when = 0, part = 0, last = performance.now();
  setInterval(() => { const now = performance.now(), dt = Math.min(2, (now - last) / 1000); last = now;
    const free = me.natural + me.grade * 9, want = me.stop ? 0 : me.mode === 'erg' ? me.target : free, can = me.stop ? 0 : me.legs < 1 ? Math.min(want, 330 * me.legs) : want, short = want > 0 ? can / want : 1;
    me.watts += (can - me.watts) * Math.min(1, dt * 1.3); const cad = me.stop ? 0 : 89 * (short < 0.97 ? Math.max(0.25, short * 0.62) : 1) + Math.sin(now / 2300) * 2; me.cad += (cad - me.cad) * Math.min(1, dt * 0.9);
    const steady = 78 + Math.min(1.5, me.watts / 250) * 82; me.bpm += (steady - me.bpm) * Math.min(1, dt / 38);
    part += me.cad / 60 * dt; while (part >= 1) { part--; revs++; when = now / 1000 * 1024 - part / Math.max(0.2, me.cad / 60) * 1024; }
    const w = Math.max(0, Math.round(me.watts + (me.stop ? 0 : (Math.random() - 0.5) * 9))); power.say([...u16(0x20), ...u16(w), ...u16(revs & 65535), ...u16(Math.round(when) & 65535)]); bikeData.say([...u16(0x44), ...u16(0), ...u16(Math.round(me.cad * 2)), ...u16(w)]); }, 500);
  setInterval(() => heart.say([0x00, Math.round(me.bpm + (Math.random() - 0.5) * 2)]), 1000);
  me.trainer = device('pretend-trainer', 'Pretend trainer', { ...(opts.ftmsOnly ? {} : { cycling_power: { cycling_power_measurement: power } }), 0x1826: { 0x2AD9: point, 0x2AD2: bikeData, 0x2ACC: feature } });
  me.strap = device('pretend-strap', 'Pretend strap', { heart_rate: { heart_rate_measurement: heart } });
  return me;
}
