'use strict';

const BOTH_GAP = 0.4;   // clear seconds on each side of a two-button spot

MG.Chart = class {
    constructor(track, seed, plan, startLayer = 0) {
        this.track = track;
        this.rand = MG.rng(seed);
        this.plan = plan;
        this.length = track.end - track.start;
        this.bar = 0;
        this.notes = [];
        this.layers = [];
        this.segs = [];         // the hand: { t, th, v }, v signed degrees per second
        this.pushes = [];       // which way the circle is being pulled: { t, ang }
        this.turns = [];
        this.caves = [];        // { bar, bars, start, end }
        this.caveFrom = null;   // none before this time
        this.lastTurn = -99;
        this.lastHold = -99;
        this.block = MG.CFG.firstNote;
        this.carry = 0;
        this.pattern = [];
        this.intro = 0;
        this.peaks = this.findPeaks();
        this.addLayer(startLayer, 0, 0);
    }

    beatTime(i) {
        const f = Math.floor(i), b = this.track.beats;
        return (f === i ? b[f] : MG.lerp(b[f], b[f + 1], i - f)) - this.track.start;
    }

    addLayer(index, t, bar) {
        const spec = MG.layerSpec(index, this.plan);
        this.goal = spec.speed; this.per = 0;
        this.layers.push({ start: t, bar, spec, index });
        this.spec = spec;
        this.spin(t, bar);
        this.intro = spec.rule && spec.rule !== 'base' ? 2 : 0;
        spec.from = Math.max(t, MG.CFG.firstNote);
        if (this.layers.length > 1 && this.intro) {
            const L = MG.CFG.lesson;
            spec.from = t + MG.CFG.rest;
            if (spec.rule === 'steer') {
                spec.lesson = { start: t + L.lead, end: t + L.lead + L.ways.length * L.every };
                spec.from = spec.lesson.end + L.after;
                L.ways.forEach((ang, i) => this.pushes.push({ t: spec.lesson.start + i * L.every, ang }));
            }
            this.block = Math.max(this.block, spec.from);
            this.carry = 0;
            this.pattern = [];
        }
        if (spec.cave && this.caveFrom == null) this.caveFrom = spec.from + (this.layers.length > 1 ? 2 : 8);
    }

    spin(t, bar, rush = false) {
        const len = this.track.beatLens[bar], goal = this.goal * (rush ? MG.CFG.cave.speed : 1), last = this.segs[this.segs.length - 1];
        if (!this.per || rush !== this.rushing || Math.abs(360 / (this.per * len) / goal - 1) > 0.2) this.per = Math.max(rush ? 2 : 2.5, Math.round(360 / goal / len * 2) / 2);
        this.rushing = rush;
        const v = 360 / (this.per * len);
        if (!rush) this.spec.speed = v;
        if (!last || Math.abs(v / Math.abs(last.v) - 1) > 0.002) this.segs.push({ t, th: last ? this.theta(t) : 0, v: last && last.v < 0 ? -v : v });
    }

    findPeaks() {
        const C = MG.CFG.cave, D = this.track.drive, N = this.track.bars, time = (b) => this.beatTime(b * 4), all = [];
        for (let b = 2; b < N - 1; b++) {
            const bars = Math.max(1, Math.round(C.secs / (this.track.beatLens[b] * 8))) * 2;
            if (b + bars > N) continue;
            let mean = 0;
            for (let i = 0; i < bars; i++) mean += D[b + i] / bars;
            all.push({ bar: b, bars, mean, score: mean + 0.3 * Math.max(0, mean - (D[b - 1] + D[b - 2]) / 2) + (b % 4 === 0 ? 0.02 : 0) });
        }
        const floor = all.map((p) => p.mean).sort((a, b) => a - b)[Math.floor(all.length * C.share)], picked = [];
        for (const p of all.filter((q) => q.mean >= floor).sort((a, b) => b.score - a.score)) {
            if (picked.every((q) => time(p.bar) - time(q.bar + q.bars) >= C.apart || time(q.bar) - time(p.bar + p.bars) >= C.apart)) picked.push(p);
        }
        return picked.sort((a, b) => a.bar - b.bar);
    }

    secs(i) {
        const S = MG.CFG.layerSeconds, spec = this.layers[i].spec;
        return S[Math.min(i, S.length - 1)] + (spec.lesson ? spec.from - this.layers[i].start - MG.CFG.rest : 0);
    }

    seg(t) {
        const s = this.segs;
        let i = s.length - 1;
        while (i > 0 && s[i].t > t) i--;
        return s[i];
    }
    theta(t) { const s = this.seg(t); return s.th + s.v * (t - s.t); }
    speed(t) { return this.seg(t).v; }

    layerAt(t) {
        let i = this.layers.length - 1;
        while (i > 0 && this.layers[i].start > t) i--;
        return this.layers[i];
    }

    ensure(t) { while (this.bar < this.track.bars && this.beatTime(this.bar * 4) < t) this.nextBar(); }

    nextBar() {
        const k = this.bar++, C = MG.CFG, rand = this.rand;
        const t0 = this.beatTime(k * 4), t1 = this.beatTime(k * 4 + 4), dur = t1 - t0;
        const cur = this.layers[this.layers.length - 1];
        const want = this.secs(this.layers.length - 1);
        const old = this.caves[this.caves.length - 1], V = C.cave;
        let cave = old && k < old.bar + old.bars ? old : null;
        const peak = this.spec.cave && !cave ? this.peaks.find((p) => p.bar > k && this.beatTime(p.bar * 4) >= this.caveFrom) : null;
        const rule = this.plan.fresh[cur.index + 1], room = rule === 'steer' ? 18 : rule ? 9 : 3;
        if (k > cur.bar && (k - cur.bar) % 2 === 0 && t0 - cur.start >= want - dur && this.length - t0 > Math.max(12, room + 3) && !cave && !(peak && this.beatTime(peak.bar * 4) - t0 < room)) this.addLayer(cur.index + 1, t0, k);
        else this.spin(t0, k, !!cave);
        let spec = this.spec, stop = t1;
        const since = k - this.layers[this.layers.length - 1].bar;
        if (peak && peak.bar === k + 1) {
            cave = { bar: k + 1, bars: peak.bars, start: t1, end: this.beatTime((k + 1 + peak.bars) * 4) };
            this.caves.push(cave);
            stop = t1 - V.before;
        } else if (cave) {
            if (k === cave.bar) { this.carry = 0; this.pattern = []; }
            const nps = Math.max(V.nps[0] + V.nps[1] * (spec.index - 4), V.nps[2] * spec.nps);
            spec = { ...spec, rush: true, nps, minGap: spec.pRmb ? V.minGap : V.swap, pTurn: 0, pHold: 0, pBoth: 0 };
        }
        if (old && k === old.bar + old.bars) { this.block = Math.max(this.block, old.end + V.after); this.carry = 0; this.pattern = []; }

        if (spec.drift && since % 2 === 0 && (!spec.lesson || t0 >= spec.lesson.end)) {
            const last = this.pushes.length ? this.pushes[this.pushes.length - 1].ang : rand() * 360;
            this.pushes.push({ t: t0, ang: (last + (spec.lesson ? 90 * (1 + Math.floor(rand() * 3)) : 80 + rand() * 200)) % 360 });
        }

        const lean = 0.88 + 0.24 * this.track.energy[k];
        const usable = MG.clamp((stop - Math.max(t0, this.block)) / dur, 0, 1);
        this.carry += spec.nps * (this.intro ? 0.8 : 1) * dur * lean * usable;

        const g = this.track.grid, slots = [];
        if (k % 4 === 0) this.pattern = [];
        for (let b = 0; b < 4; b++) for (let s = 0; s < g; s++) {
            const beat = k * 4 + b + s / g, t = this.beatTime(beat);
            const meter = s === 0 ? [1, 0.8, 0.92, 0.8][b] : s * 2 === g ? 0.5 : g === 3 ? (s === 2 ? 0.5 : 0.12) : 0.15;
            const strength = this.track.strength[(k * 4 + b) * g + s];
            slots.push({ t, beat, id: b * g + s, on: s === 0, score: 0.5 * strength + 0.5 * meter + (this.pattern.includes(b * g + s) ? 0.3 : 0) + 0.1 * rand() });
        }
        const picked = [], most = Math.ceil(spec.nps * 1.4 + 0.3);
        const close = (a, skip) => [...this.notes.slice(-2), ...picked].filter((p) => p !== skip && Math.abs(p.t - a.t) < V.swap);
        const stream = (s) => { const c = close(s); return c.length > 1 || (c.length === 1 && close(c[0], c[0]).length > 0); };
        const n = Math.floor(this.carry);
        for (const s of slots.slice().sort((a, b) => b.score - a.score)) {
            if (picked.length >= n) break;
            if (s.t < this.block - 1e-6 || s.t > stop - 1e-6 || picked.some((p) => Math.abs(p.t - s.t) < spec.minGap - 0.004)) continue;
            const near = picked.filter((p) => Math.abs(p.t - s.t) < 0.98).length + this.notes.slice(-12).filter((p) => s.t - p.t < 0.98).length;
            if (near >= most + 1 || (spec.rush && stream(s))) continue;
            picked.push(s);
        }
        picked.sort((a, b) => a.t - b.t);
        if (picked.length) this.pattern = picked.map((p) => p.id);
        this.carry = Math.min(1.5, this.carry - picked.length);

        for (const s of picked) {
            if (s.t < this.block - 1e-6) { this.carry = Math.min(1.5, this.carry + 0.5); continue; }
            this.place(s, spec, stop);
        }
    }

    place(s, spec, barEnd) {
        const rand = this.rand, prev = this.last();
        const intro = this.intro > 0 ? spec.rule : null;
        const n = { t: s.t, end: s.t, btn: 0, core: false, turn: false, hold: false, both: false, state: 0, layer: spec.index };

        if (spec.pRmb) {
            const gap = prev ? s.t - prev.end : 9, quick = gap < 0.27;
            if (intro === 'rmb') n.btn = 1;
            else if (spec.rush && prev) n.btn = 1 - prev.btn;
            else if (prev && (quick || rand() < spec.pSame)) n.btn = prev.btn;
            else n.btn = rand() < spec.pRmb ? 1 : 0;
        }
        const canTurn = spec.pTurn && s.t - this.lastTurn >= spec.turnEvery - 0.01 && s.on;
        const canHold = spec.pHold && s.t - this.lastHold >= spec.holdEvery;
        const canBoth = spec.pBoth && s.on && (!prev || s.t - prev.end >= BOTH_GAP);
        if (canBoth && (intro === 'both' || (!intro && rand() < spec.pBoth))) { n.both = true; n.btn = 0; }
        else if (canTurn && intro !== 'hold' && (intro === 'turn' || rand() < spec.pTurn)) n.turn = true;
        else if (canHold && (intro === 'hold' || rand() < spec.pHold)) {
            const longest = Math.min(1.7, 185 / spec.speed);
            const fits = [1, 1.5, 2, 3].filter((b) => {
                const e = this.beatTime(s.beat + b);
                return e - s.t >= 0.55 && e - s.t <= longest && e <= barEnd + 1e-3 && (b !== 1.5 || this.track.grid === 4);
            });
            if (fits.length) { n.hold = true; n.beats = fits[Math.floor(rand() * fits.length)]; n.beat = s.beat; n.end = this.beatTime(s.beat + n.beats); }
        }
        if (spec.pCore && !n.hold) n.core = intro === 'core' || rand() < spec.pCore;
        n.first = intro === 'core';

        if (!this.fit(n, spec, prev)) { this.carry = Math.min(1.5, this.carry + 0.5); return; }
        this.notes.push(n);
        if (intro && (n.btn && intro === 'rmb' || n[intro] || (intro !== 'rmb' && !(intro in n)))) { if (intro === 'rmb' || intro in n) n.first = intro; this.intro--; }
        if (n.turn) {
            this.lastTurn = n.t;
            this.turns.push(n.t);
            this.segs.push({ t: n.t, th: n.th, v: -this.speed(n.t - 1e-4) });
            this.block = n.t + 0.44;
        } else if (n.hold) {
            this.lastHold = n.end;
            this.block = n.end + Math.max(0.36, spec.minGap);
        } else this.block = Math.max(this.block, n.t + (n.both ? Math.max(BOTH_GAP, spec.minGap) : spec.minGap) - 0.004);
    }

    last() { return this.notes[this.notes.length - 1]; }

    fit(n, spec, prev) {
        const C = MG.CFG;
        n.th = this.theta(n.t);
        n.v = this.speed(n.t - 1e-4);                             // the hand's speed on the way in, and out
        n.w = n.turn ? n.v : this.speed(n.end + 1e-4);
        n.span = Math.abs(n.v) * (n.end - n.t);
        n.pre = n.post = spec.window;   // how long before and after its moment the spot can be hit
        n.gp = n.ga = C.grace;          // and past its visible edges, before and after
        n.coreHw = spec.core;
        if (n.core && !n.turn && !n.first && this.rand() < 0.8) {
            const most = 1 - (n.coreHw + 0.015) / spec.window, s = most * (0.45 + 0.55 * this.rand()) * (this.rand() < 0.5 ? -1 : 1);
            n.pre *= 1 + s;
            n.post *= 1 - s;
        }
        if (prev) {
            const gap = n.t - prev.end, most = 0.42 * gap;
            n.pre = Math.min(n.pre, most);
            prev.post = Math.min(prev.post, most);
            if (gap < C.cave.swap) {
                n.gp = prev.ga = C.cave.slack;
                n.core = prev.core = false;
            } else { n.gp = Math.min(n.gp, 0.07 * gap); prev.ga = Math.min(prev.ga, 0.07 * gap); }
        }
        const speed = Math.abs(n.v);
        const lead = Math.min(C.maxLead, C.leadAngle / speed, (335 - n.span) / speed);
        n.show = n.t - lead;
        const T = this.turns;
        if (T.length > 1 && T[T.length - 2] > n.show) n.show = T[T.length - 2];
        for (let i = this.notes.length - 1; i >= 0; i--) {
            const o = this.notes[i];
            if (n.t - o.t > 6) break;
            if (o.end + o.post > n.show && this.apart(n, o) < (o === prev && !o.turn ? 2 : 5)) n.show = o.end + o.post;
        }
        return n.t - n.show >= C.minRead;
    }

    apart(n, o) {
        const [a0, a1] = MG.arc(n), [b0, b1] = MG.arc(o);
        const d = Math.abs((((a0 + a1 - b0 - b1) / 2 + 180) % 360 + 360) % 360 - 180);
        return d - (a1 - a0 + b1 - b0) / 2;
    }
};

MG.arc = (n) => {
    const a = n.th - n.v * n.pre, b = n.th + Math.sign(n.v) * n.span + n.w * n.post;
    return [Math.min(a, b), Math.max(a, b)];
};
