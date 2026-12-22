'use strict';

(() => {
    const SR = 22050, HOP = 220, N = 1024, FPS = SR / HOP;

    const fftSetup = () => {
        const cos = new Float32Array(N / 2), sin = new Float32Array(N / 2), rev = new Uint16Array(N), win = new Float32Array(N);
        for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = Math.sin(2 * Math.PI * i / N); }
        const bits = Math.log2(N);
        for (let i = 0; i < N; i++) {
            let r = 0;
            for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
            rev[i] = r;
            win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
        }
        return { cos, sin, rev, win };
    };

    const fft = (re, im, S) => {
        for (let size = 2; size <= N; size <<= 1) {
            const half = size >> 1, step = N / size;
            for (let i = 0; i < N; i += size) {
                for (let j = i, k = 0; j < i + half; j++, k += step) {
                    const c = S.cos[k], s = S.sin[k];
                    const tr = re[j + half] * c + im[j + half] * s, ti = im[j + half] * c - re[j + half] * s;
                    re[j + half] = re[j] - tr; im[j + half] = im[j] - ti;
                    re[j] += tr; im[j] += ti;
                }
            }
        }
    };

    const mono = async (buffer) => {
        const off = new OfflineAudioContext(1, Math.ceil(buffer.duration * SR), SR);
        const src = off.createBufferSource();
        src.buffer = buffer;
        src.connect(off.destination);
        src.start();
        return (await off.startRendering()).getChannelData(0);
    };

    const onsets = async (x, progress) => {
        const S = fftSetup(), frames = Math.max(1, Math.floor((x.length - N) / HOP));
        const edges = [];
        for (let b = 0; b <= 24; b++) edges.push(Math.max(1, Math.round(35 * Math.pow(9000 / 35, b / 24) * N / SR)));
        for (let b = 1; b <= 24; b++) if (edges[b] <= edges[b - 1]) edges[b] = edges[b - 1] + 1;
        const freq = edges.map((e) => e * SR / N);
        const low = new Float32Array(frames), mid = new Float32Array(frames), high = new Float32Array(frames), rms = new Float32Array(frames);
        const re = new Float32Array(N), im = new Float32Array(N);
        let prev = new Float32Array(24), cur = new Float32Array(24);
        for (let f = 0; f < frames; f++) {
            const o = f * HOP;
            let e = 0;
            for (let i = 0; i < N; i++) { const v = x[o + i]; e += v * v; re[S.rev[i]] = v * S.win[i]; im[i] = 0; }
            rms[f] = Math.sqrt(e / N);
            fft(re, im, S);
            for (let b = 0; b < 24; b++) {
                let p = 0;
                for (let k = edges[b]; k < edges[b + 1]; k++) p += re[k] * re[k] + im[k] * im[k];
                cur[b] = Math.log(1 + 12 * Math.sqrt(p / (edges[b + 1] - edges[b])));
                const d = f ? Math.max(0, cur[b] - prev[b]) : 0;
                if (freq[b] < 160) low[f] += d; else if (freq[b] < 2000) mid[f] += d; else high[f] += d;
            }
            [prev, cur] = [cur, prev];
            if (f % 3000 === 2999) { progress(f / frames); await new Promise((r) => setTimeout(r)); }
        }
        return { low: tidy(low), mid: tidy(mid), high: tidy(high), bass: low, all: low.map((v, i) => v + mid[i] + high[i]), rms, frames };
    };

    const tidy = (a) => {
        const n = a.length, out = new Float32Array(n), W = Math.round(FPS * 0.4), V = Math.round(FPS * 4);
        const cum = new Float64Array(n + 1), sq = new Float64Array(n + 1);
        let total = 0;
        for (let i = 0; i < n; i++) { cum[i + 1] = cum[i] + a[i]; sq[i + 1] = sq[i] + a[i] * a[i]; }
        total = Math.sqrt(sq[n] / n) || 1;
        for (let i = 0; i < n; i++) {
            const l = Math.max(0, i - W), r = Math.min(n, i + W), L = Math.max(0, i - V), R = Math.min(n, i + V);
            const m = (cum[r] - cum[l]) / (r - l), s = Math.sqrt((sq[R] - sq[L]) / (R - L));
            out[i] = Math.max(0, a[i] - m) / (0.7 * s + 0.3 * total);
        }
        return out;
    };

    const at = (a, f) => {
        const i = Math.floor(f);
        return i < 0 || i + 1 >= a.length ? 0 : a[i] + (a[i + 1] - a[i]) * (f - i);
    };

    const findPeriod = (env) => {
        const maxLag = Math.ceil(FPS * 8.1), n = env.length, ac = new Float32Array(maxLag + 2);
        for (let l = 1; l <= maxLag; l++) { let s = 0; for (let i = l; i < n; i++) s += env[i] * env[i - l]; ac[l] = s / Math.max(1, n - l); }
        let best = 0, bpm = 120;
        for (let b = 84; b < 168; b += 0.2) {
            const lag = 60 / b * FPS;
            const s = at(ac, lag) + 0.6 * at(ac, 2 * lag) + 1.3 * at(ac, 4 * lag) + 0.6 * at(ac, 8 * lag);
            if (s > best) { best = s; bpm = b; }
        }
        return bpm;
    };

    const fold = (bpm) => { while (bpm < 84) bpm *= 2; while (bpm >= 168) bpm /= 2; return bpm; };

    const steady = (env, bpm, spread) => {
        const dur = env.length / FPS, p0 = 60 / bpm, count = Math.floor(dur / p0);
        const score = (p, a) => { let s = 0, k = 0; for (let t = a; t < dur; t += p, k++) s += at(env, t * FPS); return s / Math.max(1, k); };
        let best = { s: -1, p: p0, a: 0 };
        const dp = 0.02 / Math.max(20, count), range = spread * p0;
        for (let p = p0 - range; p <= p0 + range + 1e-9; p += dp) {
            for (let a = 0; a < p; a += 0.012) { const s = score(p, a); if (s > best.s) best = { s, p, a }; }
            if (!range) break;
        }
        const c = best;
        for (let i = -12; i <= 12; i++) for (let j = -14; j <= 14; j++) {
            const p = c.p + (range ? i * dp / 8 : 0), a = c.a + j * 0.001, s = score(p, a);
            if (s > best.s) best = { s, p, a };
        }
        return best;
    };

    const median = (l) => { const o = Array.from(l).sort((a, b) => a - b), n = o.length; return n ? (o[(n - 1) >> 1] + o[n >> 1]) / 2 : 0; };

    const A = 32, B = 80, K = B - A + 1;   // beat lengths in frames: 188 to 75 BPM
    const path = async (env) => {
        const n = env.length, H = 100, W = 400, cols = Math.ceil(n / H) + 1, fit = new Float32Array(cols * K), sure = new Float32Array(cols);
        const ac = new Float32Array(4 * B + 4);
        for (let c = 0; c < cols; c++) {
            const l = Math.max(0, c * H - W), r = Math.min(n, c * H + W);
            let zero = 1e-9;
            for (let i = l; i < r; i++) zero += env[i] * env[i];
            for (let lag = A / 2; lag < ac.length; lag++) { let s = 0; for (let i = l + lag; i < r; i++) s += env[i] * env[i - lag]; ac[lag] = r - l > lag * 1.3 ? s / (r - l - lag) / (zero / (r - l)) : 0; }
            const v = Array.from({ length: K }, (_, k) => {
                const p = A + k, bpm = 60 * FPS / p;
                return (0.8 * (ac[p >> 1] + ac[(p + 1) >> 1]) / 2 + 1.2 * ac[p] + 0.6 * Math.max(ac[2 * p - 1], ac[2 * p], ac[2 * p + 1]) + 0.9 * Math.max(ac[3 * p - 1], ac[3 * p], ac[3 * p + 1]) + 1.1 * Math.max(ac[4 * p - 2], ac[4 * p - 1], ac[4 * p], ac[4 * p + 1], ac[4 * p + 2])) * Math.exp(-0.5 * Math.pow(Math.log2(bpm / 118) / 1.6, 2));
            });
            const top = Math.max(...v), mid = median(v);
            sure[c] = MG.clamp((top - mid) / 0.8, 0, 1);
            for (let k = 0; k < K; k++) fit[c * K + k] = sure[c] * Math.pow(Math.max(0, (v[k] - mid) / (top - mid + 1e-9)), 3);
            if (c % 60 === 59) await new Promise((q) => setTimeout(q));
        }
        const D = new Float32Array(n * K), from = new Uint8Array(n * K), pay = new Float32Array(K * K);
        for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) pay[a * K + b] = 260 * Math.abs(Math.log((A + a) / (A + b)));
        for (let i = 0; i < n; i++) {
            const hit = Math.min(1, env[i] / 4), c = Math.min(cols - 1, Math.round(i / H)) * K;
            for (let k = 0; k < K; k++) {
                const p = A + k, j = (i - p) * K;
                let best = 0, q0 = 255;
                if (j >= 0) { best = -1e9; for (let q = 0; q < K; q++) { const s = D[j + q] - pay[k * K + q]; if (s > best) { best = s; q0 = q; } } }
                D[i * K + k] = best + p * (hit + fit[c + k]); from[i * K + k] = q0;
            }
            if (i % 9000 === 8999) await new Promise((q) => setTimeout(q));
        }
        let i = n - 1, k = 0, top = -1;
        for (let t = Math.max(0, n - B); t < n; t++) for (let q = 0; q < K; q++) if (D[t * K + q] > top) { top = D[t * K + q]; i = t; k = q; }
        const beats = [];
        for (;;) { beats.push(i); const q = from[i * K + k]; if (q === 255) break; i -= A + k; k = q; }
        return { beats: beats.reverse(), sure: (t) => sure[MG.clamp(Math.round(t * FPS / H), 0, cols - 1)] };
    };

    const polish = (frames, env) => {
        const n = frames.length, step = (i, j) => median(Array.from({ length: j - i }, (_, k) => frames[i + k + 1] - frames[i + k]));
        const jump = frames.map((_, i) => (i > 4 && i < n - 5 ? Math.abs(Math.log(step(i, i + 5) / step(i - 5, i))) : 0)), cuts = [0];
        jump.forEach((v, i) => { if (v > 0.045 && i - cuts[cuts.length - 1] >= 8 && v >= Math.max(...jump.slice(Math.max(0, i - 4), i + 5))) cuts.push(i); });
        const seen = frames.map((f) => {
            let m = f;
            for (let i = Math.max(1, f - 4); i <= Math.min(env.length - 2, f + 4); i++) if (env[i] > env[m]) m = i;
            const a = env[m - 1] || 0, b = env[m], c = env[m + 1] || 0, d = a - 2 * b + c;
            return b > 0.4 ? [m + (d < 0 ? 0.5 * (a - c) / d : 0), b] : [f, 0.05];
        });
        const line = (l, r, at) => {
            let keep = Array.from({ length: r - l }, (_, k) => l + k), f = (i) => i;
            for (let round = 0; round < 3; round++) {
                let w = 0, x = 0, y = 0, xx = 0, xy = 0;
                for (const i of keep) { const [v, g] = seen[i]; w += g; x += g * i; y += g * v; xx += g * i * i; xy += g * i * v; }
                const d = w * xx - x * x, b = d ? (w * xy - x * y) / d : 0, a = (y - b * x) / w;
                f = (i) => a + b * i;
                const better = keep.filter((i) => Math.abs(seen[i][0] - f(i)) < 4);
                if (better.length < 4 || better.length === keep.length) break;
                keep = better;
            }
            return at == null ? f : f(at);
        };
        const beats = [];
        cuts.forEach((l, j) => {
            const r = j + 1 < cuts.length ? cuts[j + 1] : n, f = line(l, r), hits = [];
            for (let i = l; i < r; i++) if (seen[i][1] > 0.4) hits.push(Math.abs(seen[i][0] - f(i)));
            const even = hits.filter((v) => v < 2.5).length > 0.8 * hits.length;
            for (let i = l; i < r; i++) beats.push((even ? f(i) : line(Math.max(l, Math.min(i - 4, r - 9)), Math.min(r, Math.max(i + 5, l + 9)), i)) / FPS);
        });
        return { beats, cuts };
    };

    const mean = (beats, f) => { let s = 0; for (const b of beats) s += f(b); return s / Math.max(1, beats.length); };

    MG.analyze = async (buffer, opts = {}, progress = () => {}) => {
        const x = await mono(buffer);
        const on = await onsets(x, progress);
        const env = new Float32Array(on.frames);
        for (let i = 0; i < env.length; i++) env[i] = on.low[i] + 0.7 * on.mid[i] + 0.45 * on.high[i];
        const dur = buffer.duration;

        const lowAt = (l) => mean(l, (b) => at(on.low, b * FPS) + 0.4 * at(on.mid, b * FPS));
        let beats = [], cuts = [0], isSteady = true;
        if (opts.bpm && opts.offset != null) for (let t = opts.offset; t <= dur + 0.012; t += 60 / fold(opts.bpm)) beats.push(t);
        else {
            const bpm = opts.bpm ? fold(opts.bpm) : findPeriod(env), { p, a } = steady(env, bpm, opts.bpm ? 0 : 0.012);
            const even = (from) => { const l = []; for (let t = from; t <= dur + 0.012; t += p) l.push(t); return l; };
            const off = lowAt(even(a + p / 2)) > 1.25 * lowAt(even(a)) ? (a + p / 2) % p : a;
            beats = even((off + LAG + p) % p);
            if (!opts.bpm) {
                const free = await path(env), got = polish(free.beats, env);
                const hit = (l, t) => mean(l.filter((b) => b >= t && b < t + 8), (b) => Math.min(3, Math.max(at(env, b * FPS - 1), at(env, b * FPS), at(env, b * FPS + 1))));
                const fixed = even(a);
                let lost = 0, slid = 0;
                for (let t = 0; t + 8 <= dur; t += 4) {
                    if (free.sure(t + 4) < 0.35 || hit(fixed, t) >= 0.6 * hit(got.beats, t)) continue;
                    const l = got.beats.filter((b) => b >= t && b < t + 8), r = Math.log2((l[l.length - 1] - l[0]) / (l.length - 1) / p);
                    if (Math.abs(r - Math.round(r)) > 0.02) lost += 4; else slid += 4;
                }
                if (lost >= 8 || slid > 0.3 * dur) {
                    isSteady = false; cuts = [0]; beats = [];
                    const swell = (l) => mean(l, (b) => { let m = 0; for (let k = -2, f = Math.round(b * FPS); k <= 2; k++) m = Math.max(m, (on.rms[f + k + 2] || 0) - (on.rms[f + k - 2] || 0)); return m; }) * Math.sqrt(mean(l, (b) => at(env, b * FPS)));
                    got.cuts.forEach((c, j) => {
                        const part = got.beats.slice(c, got.cuts[j + 1]), Q = [0, 0.5, 0.25, 0.75], ways = Q.map((q) => (q ? part.map((b, i) => (i + 1 < part.length ? MG.lerp(b, part[i + 1], q) : Infinity)) : part));
                        const wins = Array.from({ length: Math.max(1, Math.floor(part.length / 8)) }, (_, w) => [w * 8, part.length - w * 8 < 16 ? part.length : w * 8 + 8]);
                        const v = wins.map(([l, r]) => ways.map((way) => swell(way.slice(l, r).filter((b) => b < dur)))), floor = 0.25 * median(v.map((r) => r[0])) + 1e-9;
                        let sum = Q.map(() => 0);
                        const back = v.map((r) => {
                            const top = sum.indexOf(Math.max(...sum)), was = sum.map((x, q) => (sum[top] - 1.5 > x ? top : q));
                            sum = sum.map((x, q) => Math.max(x, sum[top] - 1.5) + Math.log(r[q] + floor) - (q ? 0.14 : 0));
                            return was;
                        });
                        let l = [], q = sum.indexOf(Math.max(...sum));
                        for (let w = wins.length - 1; w >= 0; w--) { l = ways[q].slice(...wins[w]).filter((b) => b < dur).concat(l); q = back[w][q]; }
                        if (j) cuts.push(beats.length);
                        beats = beats.concat(l.map((b) => b + LAG).filter((b) => !beats.length || b > beats[beats.length - 1] + 0.2));
                    });
                }
            }
        }
        if (beats.length < 17) throw new Error('short');

        const downbeat = (l) => {
            const s = [0, 1, 2, 3].map((k) => { let v = 0; for (let i = k; i < l.length; i++) v += ((i - k) % 4 === 0 ? 1 : (i - k) % 4 === 2 ? 0.35 : -0.35) * at(on.low, (l[i] - LAG) * FPS); return v; });
            const top = Math.max(...s);
            return { k: s.indexOf(top), clear: top > 0 && s.filter((v) => v > 0.8 * top).length === 1 };
        };
        const loud = Float32Array.from(on.rms).sort()[Math.floor(on.rms.length * 0.6)];
        const barLoud = (i) => { let s = 0, k = 0; for (let f = Math.floor(beats[i] * FPS); f < beats[i + 4] * FPS && f < on.rms.length; f++, k++) s += on.rms[f]; return k ? s / k : 0; };
        const parts = cuts.map((c, j) => beats.slice(c, cuts[j + 1]));
        beats = parts[0].slice(opts.offset == null ? downbeat(parts[0]).k : 0);
        for (const part of parts.slice(1)) {
            const d = downbeat(part), extra = part.length >= 16 && d.clear ? (beats.length + d.k) % 4 : 0;
            if (beats.length > 4 * extra + 4) for (let j = extra; j > 0; j--) beats.splice(beats.length - 4 * j + 1, 1);
            beats = beats.concat(part.filter((b) => b > beats[beats.length - 1] + 0.2));
        }
        let quiet = 0;
        while (quiet + 24 < beats.length && barLoud(quiet) < loud * 0.12) quiet += 4;
        beats = beats.slice(quiet);
        beats.length = Math.floor((beats.length - 1) / 4) * 4 + 1;
        while (beats.length > 21 && barLoud(beats.length - 5) < loud * 0.12) beats.length -= 4;
        const bars = (beats.length - 1) / 4;
        if (bars < 4) throw new Error('short');

        const peak = (t) => { let m = 0; for (let f = Math.floor((t - LAG - 0.03) * FPS); f <= (t - LAG + 0.03) * FPS; f++) m = Math.max(m, env[f] || 0); return m; };
        const slotSum = (q) => { let s = 0; for (let i = 0; i + 1 < beats.length; i++) s += peak(MG.lerp(beats[i], beats[i + 1], q)); return s; };
        const grid = opts.grid || (slotSum(2 / 3) > 1.3 * slotSum(1 / 2) ? 3 : 4);

        const raw = [];
        for (let i = 0; i < bars * 4; i++) for (let j = 0; j < grid; j++) raw.push(peak(MG.lerp(beats[i], beats[i + 1], j / grid)));
        const rank = (l) => { const o = l.map((v, i) => [v, i]).sort((m, n) => m[0] - n[0]), r = new Float32Array(l.length); o.forEach(([, i], k) => { r[i] = k / Math.max(1, l.length - 1); }); return r; };
        const energy = [];
        for (let b = 0; b < bars; b++) energy.push(barLoud(b * 4));
        const per = (l, b) => { let s = 0; const f0 = Math.floor(beats[b * 4] * FPS), f1 = Math.min(l.length, Math.floor(beats[b * 4 + 4] * FPS)); for (let f = f0; f < f1; f++) s += l[f]; return s / Math.max(1, f1 - f0); };
        const scaled = (l) => { const top = l.slice().sort((a, b) => a - b)[Math.floor(l.length * 0.95)] || 1; return l.map((v) => Math.min(1.1, v / top)); };
        const all = Array.from({ length: bars }, (_, b) => b), db = energy.map((v) => 20 * Math.log10(v + 1e-6)), high = db.slice().sort((a, b) => a - b)[Math.floor(bars * 0.95)];
        const busy = scaled(all.map((b) => per(on.all, b))), bass = scaled(all.map((b) => per(on.bass, b)));
        const drive = all.map((b) => 0.4 * MG.clamp(1 + (db[b] - high) / 12, 0, 1.1) + 0.35 * busy[b] + 0.25 * bass[b]);
        const gaps = beats.slice(1).map((b, i) => b - beats[i]), beatLens = all.map((b) => median(gaps.slice(b * 4, b * 4 + 4)));

        let e = 0, highest = 0;
        for (const v of x) { e += v * v; highest = Math.max(highest, Math.abs(v)); }
        return {
            beats, bars, grid, steady: isSteady,
            bpm: 60 / median(beatLens), beatLens,
            strength: rank(raw), energy: rank(energy), drive,
            start: beats[0], end: Math.min(dur, beats[beats.length - 1]),
            loudness: Math.sqrt(e / x.length), peak: highest,
        };
    };

    const LAG = MG.ANALYZE_LAG = 0.028;
})();
