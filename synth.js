'use strict';

(() => {
    const TAU = Math.PI * 2;
    const rand = MG.rng(7);
    const buf = (sr, s) => new Float32Array(Math.ceil(sr * s));

    const filter = (x, sr, type, f, q = 0.707) => {
        const w = TAU * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
        let b0, b1, b2;
        if (type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; }
        else if (type === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -1 - c; }
        else { b0 = al; b1 = 0; b2 = -al; }
        const a0 = 1 + al, a1 = -2 * c / a0, a2 = (1 - al) / a0;
        b0 /= a0; b1 /= a0; b2 /= a0;
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < x.length; i++) {
            const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
        }
        return x;
    };
    const noise = (sr, s, env) => { const x = buf(sr, s); for (let i = 0; i < x.length; i++) x[i] = (rand() * 2 - 1) * env(i / sr); return x; };
    const drop = (sr, s, f0, f1, fall, decay, amp = 1) => {
        const x = buf(sr, s);
        let ph = 0;
        for (let i = 0; i < x.length; i++) { const t = i / sr; ph += TAU * (f1 + (f0 - f1) * Math.exp(-t * fall)) / sr; x[i] = Math.sin(ph) * Math.exp(-t * decay) * amp * Math.min(1, t * 900); }
        return x;
    };
    const modes = (sr, s, list) => {
        const x = buf(sr, s);
        for (const [f, d, a] of list) { const p = rand() * TAU; for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] += Math.sin(TAU * f * t + p) * Math.exp(-t * d) * a * Math.min(1, t * 1500); } }
        return x;
    };
    const sum = (...l) => { const x = new Float32Array(Math.max(...l.map((a) => a.length))); for (const a of l) for (let i = 0; i < a.length; i++) x[i] += a[i]; return x; };
    const gain = (x, g) => { for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
    const drive = (x, g) => { const k = Math.tanh(g); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g) / k; return x; };
    const delay = (sr, x, s) => { const o = Math.floor(s * sr), y = new Float32Array(x.length + o); y.set(x, o); return y; };
    const sweep = (sr, s, f, amp, q = 1.4) => {
        const x = noise(sr, s, () => 1), y = new Float32Array(x.length);
        let l = 0, b = 0;
        for (let i = 0; i < x.length; i++) { const t = i / sr, k = 2 * Math.sin(Math.PI * Math.min(0.24, f(t) / sr)); const h = x[i] - l - b / q; b += k * h; l += k * b; y[i] = b * amp(t); }
        return y;
    };

    const loud = (sr, x, target) => {
        const h = filter(Float32Array.from(x), sr, 'hp', 110), W = Math.floor(sr * 0.03);
        let e = 0, m = 0;
        for (let i = 0; i < h.length; i++) { e += h[i] * h[i] - (i >= W ? h[i - W] * h[i - W] : 0); m = Math.max(m, e / W); }
        const g = target / Math.sqrt(m || 1);
        for (let i = 0; i < x.length; i++) { const v = x[i] * g, a = Math.abs(v); x[i] = a > 0.7 ? Math.sign(v) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)) : v; }
        const f = Math.min(x.length, Math.floor(sr * 0.02));
        for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f;
        return x;
    };
    const looped = (sr, make, L) => {
        const F = 0.2, raw = make(L + F), n = Math.floor(L * sr), f = Math.floor(F * sr), g = raw.slice(0, n);
        for (let i = 0; i < f; i++) g[i] = raw[i] * Math.sqrt(i / f) + raw[n + i] * Math.sqrt(1 - i / f);
        return g;
    };

    const snap = (sr, lo, hi, decay, amp, s = 0.12) => filter(filter(noise(sr, s, (t) => amp * Math.exp(-t * decay)), sr, 'hp', lo), sr, 'lp', hi);
    const clap = (sr, lo, hi, amp, tail = 45) => filter(filter(noise(sr, 0.22, (t) => amp * ((t < 0.024 ? Math.exp(-(t % 0.009) * 260) : 0) + (t > 0.02 ? 0.75 * Math.exp(-(t - 0.02) * tail) : 0))), sr, 'hp', lo), sr, 'lp', hi);
    const slide = (sr, s, f0, f1, amp, peak = 0.02) => sweep(sr, s, (t) => f0 * Math.pow(f1 / f0, t / s), (t) => amp * (t < peak ? t / peak : Math.pow((s - t) / (s - peak), 2)), 1.1);

    MG.SOUND_PICKS = { hitL: 1, hitR: 1, core: 0, both: 0, hold: 0, turn: 0, miss: 0 };

    MG.sounds = (sr) => {
        const S = {}, make = (name, target, ...layers) => { S[name] = [loud(sr, sum(...layers), target)]; };

        make('hitL.0', 0.23, drop(sr, 0.12, 1450, 880, 90, 85, 0.5), snap(sr, 2200, 8500, 240, 0.7), drop(sr, 0.16, 270, 135, 60, 32, 1));
        make('hitL.1', 0.25, drive(drop(sr, 0.24, 205, 60, 40, 17, 1.1), 1.5), snap(sr, 1800, 8000, 170, 0.75), slide(sr, 0.12, 5200, 900, 0.55, 0.004));
        make('hitL.2', 0.25, drive(drop(sr, 0.2, 340, 118, 48, 23, 1), 1.4), snap(sr, 900, 5200, 130, 0.6));
        make('hitR.0', 0.23, clap(sr, 900, 6800, 0.9), drop(sr, 0.12, 235, 150, 50, 34, 0.7));
        make('hitR.1', 0.25, drive(drop(sr, 0.2, 290, 98, 46, 21, 1), 1.4), snap(sr, 2600, 9000, 190, 0.75), slide(sr, 0.11, 1300, 6200, 0.6, 0.004));
        make('hitR.2', 0.23, drop(sr, 0.12, 800, 640, 40, 55, 0.6), drop(sr, 0.1, 1780, 1600, 40, 90, 0.35), snap(sr, 2000, 8000, 230, 0.6), drop(sr, 0.14, 210, 125, 50, 34, 0.7));
        make('core.0', 0.29, drive(drop(sr, 0.5, 165, 45, 27, 9, 1.25), 1.8), snap(sr, 1500, 8500, 95, 0.8), snap(sr, 2600, 7000, 17, 0.2, 0.35));
        make('core.1', 0.27, drive(drop(sr, 0.35, 180, 58, 32, 13, 1), 1.4), snap(sr, 2800, 8500, 10, 0.55, 0.5), snap(sr, 1500, 8000, 120, 0.6));
        make('core.2', 0.27, drive(drop(sr, 0.35, 170, 55, 30, 13, 1), 1.4), modes(sr, 0.5, [[523, 13, 0.3], [1046, 15, 0.22], [2093, 26, 0.08]]), snap(sr, 2000, 8000, 160, 0.5));

        S.slide = [loud(sr, looped(sr, (L) => filter(filter(noise(sr, L, () => 1), sr, 'bp', 1500, 0.8), sr, 'lp', 4200), 1.6), 0.07)];
        S.hum = [loud(sr, looped(sr, (L) => sum(filter(noise(sr, L, () => 1.4), sr, 'lp', 240), modes(sr, L, [[110, 0, 0.5], [220, 0, 0.16]])), 2), 0.1)];
        make('tick', 0.13, drop(sr, 0.06, 1500, 1050, 90, 110, 0.7), snap(sr, 2500, 8000, 300, 0.4), drop(sr, 0.08, 330, 200, 60, 60, 0.4));
        make('holdEnd.0', 0.27, drive(drop(sr, 0.35, 185, 55, 32, 12, 1.15), 1.6), clap(sr, 1100, 7000, 0.7), slide(sr, 0.14, 1200, 5600, 0.45, 0.004));
        make('holdEnd.1', 0.27, drive(drop(sr, 0.5, 150, 42, 24, 9, 1.25), 1.8), snap(sr, 1500, 8000, 100, 0.7));
        make('holdEnd.2', 0.25, clap(sr, 900, 6800, 0.9), drop(sr, 0.15, 260, 140, 55, 30, 0.9));

        make('both.0', 0.29, drive(drop(sr, 0.6, 180, 41, 24, 7.5, 1.35), 2), clap(sr, 900, 7500, 0.9, 30), snap(sr, 1600, 8500, 130, 0.6));
        make('both.1', 0.28, clap(sr, 800, 7000, 0.9), delay(sr, gain(clap(sr, 1100, 7800, 0.9, 32), 0.8), 0.032), drive(drop(sr, 0.35, 210, 66, 36, 13, 1), 1.5));
        make('both.2', 0.29, drive(drop(sr, 0.8, 130, 36, 16, 5, 1.35), 2), snap(sr, 700, 5000, 90, 0.6));

        make('turn.0', 0.15, slide(sr, 0.17, 900, 4600, 1, 0.06));
        make('turn.1', 0.16, drop(sr, 0.05, 900, 760, 60, 90, 0.7), delay(sr, drop(sr, 0.08, 1400, 1180, 60, 80, 0.8), 0.055), snap(sr, 2200, 7000, 260, 0.3));
        make('turn.2', 0.15, slide(sr, 0.09, 3600, 1000, 1, 0.02), delay(sr, slide(sr, 0.13, 1000, 4200, 1, 0.03), 0.075));
        make('miss.0', 0.19, filter(drop(sr, 0.25, 135, 56, 30, 16), sr, 'lp', 700), snap(sr, 250, 1100, 90, 0.5));
        make('miss.1', 0.17, filter(drive(drop(sr, 0.3, 260, 74, 13, 12, 1), 2.2), sr, 'lp', 900));
        make('miss.2', 0.08, filter(drop(sr, 0.25, 90, 50, 20, 14), sr, 'lp', 400));

        make('empty', 0.07, filter(drop(sr, 0.09, 420, 240, 60, 55, 0.8), sr, 'lp', 1400));
        make('shield', 0.16, drive(drop(sr, 0.7, 150, 40, 12, 6, 1.1), 1.5), filter(noise(sr, 0.6, (t) => Math.exp(-t * 8)), sr, 'lp', 500));
        make('shieldEnd', 0.07, slide(sr, 0.3, 500, 2600, 1, 0.24));
        make('heal', 0.07, filter(modes(sr, 0.5, [[262, 9, 0.6], [392, 11, 0.4]]).map((v, i) => v * Math.min(1, i / sr / 0.03)), sr, 'lp', 1400));
        const rise = (secs, f0, f1, amp) => sweep(sr, secs, (t) => f0 * Math.pow(f1 / f0, t / secs), (t) => amp * (t / secs) ** 2.4 * (t < secs - 0.03 ? 1 : (secs - t) / 0.03));
        const impact = (secs, f0, fall, decay) => sum(drive(drop(sr, secs, f0, 34, fall, decay, 1.3), 1.9), snap(sr, 1200, 8000, 60, 0.7, 0.2), snap(sr, 1800, 6500, 7, 0.22, 0.7), filter(noise(sr, 0.8, (t) => 0.6 * Math.exp(-t * 7)), sr, 'lp', 420));
        make('layer', 0.27, filter(rise(0.95, 260, 4200, 0.9), sr, 'lp', 5000), delay(sr, impact(1.6, 125, 9, 3), 1.08));
        make('over', 0.28, drive(drop(sr, 1.8, 210, 28, 3.4, 1.9, 1.2), 1.7), filter(noise(sr, 1.2, (t) => Math.exp(-t * 4)), sr, 'lp', 500), snap(sr, 900, 5000, 60, 0.5));
        make('rise', 0.17, filter(rise(2.3, 220, 5200, 1), sr, 'lp', 5600));
        make('impact', 0.3, impact(1.3, 140, 13, 3.6));
        make('fall', 0.12, slide(sr, 0.7, 3200, 320, 1, 0.02));
        return S;
    };

    MG.room = (sr) => [0, 1].map(() => {
        const x = filter(noise(sr, 0.3, (t) => (t < 0.006 ? 0 : 0.5 * Math.exp(-t * 17))), sr, 'lp', 5200);
        for (let i = 0; i < 6; i++) x[Math.floor(sr * (0.006 + rand() * 0.03))] += (rand() < 0.5 ? -1 : 1) * 0.6;
        return x;
    });
})();
