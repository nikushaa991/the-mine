'use strict';

MG.Game = class {
    constructor(chart, on = () => {}, opts = {}) {
        this.chart = chart;
        this.on = on;
        this.factor = opts.factor || 1;   // on every point
        this.won = false;
        this.t = 0;
        this.n = 0;             // steps played
        this.log = [];          // step, what, how far the press was from it in tenths of a millisecond; three numbers each
        this.hp = MG.CFG.health;
        this.score = 0;
        this.streak = 0;
        this.head = 0;
        this.hold = null;
        this.shieldUntil = -1;
        this.recent = [];
        this.lastHit = -9;
        this.lastMiss = -9;
        this.layer = -1;
        this.turnAt = 0;
        this.caveAt = 0;
        this.cave = null;       // the cave-in that is announced or running
        this.caving = false;
        this.ring = { x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, out: false, nextDrain: 0, away: false };
        this.keys = { x: 0, y: 0 };
        this.over = false;
        this.stats = { spots: 0, hits: 0, cores: 0, misses: 0, wrong: 0, empty: 0, best: 0, offs: [] };
        chart.ensure(8);
    }

    get spec() { return this.chart.layers[Math.max(0, this.layer)].spec; }
    get mult() { return (this.spec.mult + Math.min(MG.CFG.streakBonusMax, Math.floor(this.streak / MG.CFG.streakStep) * 0.1)) * (this.caving ? MG.CFG.cave.score : 1) * this.factor; }
    shielded(t = this.t) { return t < this.shieldUntil; }

    update(t) {
        const to = Math.floor(t * MG.CFG.rate + 1e-6);
        while (this.n < to && !this.over) this.step(++this.n / MG.CFG.rate);
    }

    input(what, t = this.t) {
        this.update(t);
        if (this.over) return;
        const off = Math.round(MG.clamp(t - this.t, -MG.CFG.lateMost, 1) * 1e4);
        this.log.push(this.n, what, off);
        this.act(what, this.t + off / 1e4);
    }
    act(what, t) {
        if (what < 2) this.press(what, t);
        else if (what < 4) this.release(what - 2, t);
        else if (what > 4) this.keys = { x: (what - 5) % 3 - 1, y: Math.floor((what - 5) / 3) - 1 };
        else if (this.hold) this.finishHold(this.hold, this.t);
    }

    step(t) {
        if (this.over) return;
        const dt = MG.clamp(t - this.t, 0, 0.1), C = MG.CFG, chart = this.chart;
        const was = this.t;
        this.t = t;
        chart.ensure(t + 8);
        while (this.layer + 1 < chart.layers.length && chart.layers[this.layer + 1].start <= t) {
            this.layer++;
            this.on('layer', { layer: chart.layers[this.layer], first: this.layer === 0 });
        }
        const next = chart.layers[this.layer + 1];
        if (next && next !== this.told && t >= next.start - 1.3) { this.told = next; this.on('layerSoon', { layer: next }); }
        if (was < this.shieldUntil && t >= this.shieldUntil) this.on('shieldEnd', {});
        while (this.turnAt < chart.turns.length && chart.turns[this.turnAt] <= t) { this.turnAt++; this.on('turn', { v: chart.speed(t) }); }

        this.caves(t);

        if (this.hold) {
            const n = this.hold;
            while (n.tick <= Math.min(t, n.end)) { n.tick += C.holdTickEvery; this.score += C.points.holdTick * this.mult; }
            if (t >= n.end) this.finishHold(n, t);
        }
        for (let i = this.head; i < chart.notes.length && !this.over; i++) {
            const n = chart.notes[i];
            if (n.t > t + 1) break;
            if (n.state) continue;
            if (n.part) { if (t > n.part.t + C.bothSlack + 0.03) this.fail(n, 'half', n.part.t + C.bothSlack); }
            else if (t > n.t + n.post + n.ga + 0.03) this.fail(n, 'miss', n.t + n.post + n.ga);
        }
        while (this.head < chart.notes.length && chart.notes[this.head].state && chart.notes[this.head].state !== 3 && t - chart.notes[this.head].end > 1.5) this.head++;
        this.move(dt, t);
        if (!this.over && t >= chart.length + 0.25) this.finish();
    }

    finish() {
        this.over = this.won = true;
        this.score *= MG.CFG.finishScore;
        this.on('won', {});
    }

    caves(t) {
        const q = this.cave || this.chart.caves[this.caveAt], s = this.stats;
        if (!q || t < q.start - MG.CFG.cave.warn) return;
        if (!this.cave) { this.cave = q; this.on('caveWarn', { cave: q }); }
        if (!this.caving && t >= q.start && t < q.end) { this.caving = true; this.slips = s.misses + s.empty; this.on('cave', { cave: q }); }
        if (t < q.end + 0.15) return;
        this.caving = false; this.cave = null; this.caveAt++;
        const clean = s.misses + s.empty === this.slips, pts = clean ? Math.round(MG.CFG.points.escape * this.mult) : 0;
        this.score += pts;
        this.on('caveEnd', { clean, pts });
    }

    press(btn, t) {
        if (this.over || this.hold) return;
        const C = MG.CFG, notes = this.chart.notes;
        let wrong = null, early = null;
        for (let i = this.head; i < notes.length; i++) {
            const n = notes[i];
            if (n.state) continue;
            const d = t - n.t;
            if (n.part) {
                if (btn === n.part.btn && t - n.part.t < 0.05) return;   // a bouncing button
                return btn !== n.part.btn && t - n.part.t <= C.bothSlack ? this.hit(n, (n.part.d + d) / 2, t) : this.fail(n, 'half', t);
            }
            if (d > n.post + n.ga) continue;
            if (d >= -n.pre - n.gp) {
                if (n.both) { n.part = { btn, t, d }; return this.on('part', { note: n, btn }); }
                if (n.btn === btn) return this.hit(n, d, t);
                wrong = wrong || n;
                continue;
            }
            if (d >= -n.pre - n.gp - C.earlyZone && (n.btn === btn || n.both)) early = n;
            break;
        }
        if (wrong) return this.fail(wrong, 'wrong', t);
        if (early && t - this.lastMiss > C.forgiveMiss && t - this.lastHit > C.forgiveHit) return this.fail(early, 'early', t);
        if (this.later(t)) return this.on('later', { t });
        if (t - this.lastHit < C.forgiveHit || t - this.lastMiss < C.forgiveMiss) return;
        this.stats.empty++;
        this.streak = 0;
        this.lastMiss = t;
        this.on('empty', { t });
        this.damage(C.damage.empty, 'empty', t);
    }

    later(t) {
        const turn = this.chart.turns[this.turnAt], th = this.chart.theta(t);
        return turn > t && this.chart.notes.some((n) => {
            if (n.state || n.t <= turn || n.show > t) return false;
            const [a, b] = MG.arc(n), off = ((th - (a + b) / 2 + 180) % 360 + 360) % 360 - 180;
            return Math.abs(off) < (b - a) / 2 + 4;
        });
    }

    release(btn, t) {
        const n = this.hold;
        if (!n || n.btn !== btn) return;
        if (t >= n.end - MG.CFG.releaseEarly) return this.finishHold(n, t);
        this.hold = null;
        n.state = 2; n.done = t; n.broken = t;
        this.streak = 0;
        this.lastMiss = t;
        this.stats.misses++;
        this.on('holdBreak', { note: n });
        this.damage(MG.CFG.damage.holdBreak, 'holdBreak', t);
    }

    hit(n, d, t) {
        const C = MG.CFG, core = n.core && Math.abs(d) <= n.coreHw + 0.006;
        this.streak++;
        this.lastHit = t;
        this.stats.spots++;
        this.stats.hits++;
        this.stats.offs.push(d);
        if (core) this.stats.cores++;
        this.stats.best = Math.max(this.stats.best, this.streak);
        const P = C.points, pts = Math.round((n.both ? (core ? P.bothCore : P.both) : core ? P.core : n.turn ? P.turn : P.hit) * this.mult);
        this.score += pts;
        n.hitAt = t;
        if (n.hold) { n.state = 3; n.tick = t + C.holdTickEvery; this.hold = n; } else { n.state = 1; n.done = t; }
        this.on('hit', { note: n, d, core, pts });
        const heal = C.heal.amount * MG.clamp(1 - (this.spec.index - C.heal.fadeFrom) / C.heal.fadeOver, 0, 1);
        if (heal && this.streak % C.heal.every === 0 && this.hp < C.health) {
            this.hp = Math.min(C.health, this.hp + heal);
            this.on('heal', {});
        }
    }

    finishHold(n, t) {
        this.hold = null;
        n.state = 1; n.done = t;
        this.lastHit = t;
        const pts = Math.round(MG.CFG.points.holdEnd * this.mult);
        this.score += pts;
        this.on('holdEnd', { note: n, pts });
    }

    fail(n, why, t) {
        n.state = 2; n.done = this.t; n.why = why;
        this.streak = 0;
        this.lastMiss = t;
        this.stats.spots++;
        this.stats.misses++;
        if (why === 'wrong') this.stats.wrong++;
        this.on('miss', { note: n, why });
        this.damage(MG.CFG.damage[why], why, t);
    }

    damage(amount, why, t) {
        const S = MG.CFG.shield;
        if (this.shielded(t)) return this.on('blocked', { why });
        if (this.caving && why !== 'drain') amount *= MG.CFG.cave.damage;
        this.hp = Math.max(0, this.hp - amount);
        this.on('hurt', { amount, why });
        if (this.hp <= 0) { this.over = true; return this.on('over', {}); }
        if (why === 'drain') return;
        this.recent = this.recent.filter((r) => t - r.t < S.window);
        this.recent.push({ t, amount });
        if (this.recent.reduce((s, r) => s + r.amount, 0) >= S.threshold) {
            this.recent = [];
            this.shieldUntil = t + S.duration;
            this.on('shield', { duration: S.duration });
        }
    }

    pull(t) {
        const p = this.chart.pushes;
        let i = p.length - 1;
        while (i >= 0 && p[i].t > t) i--;
        if (i < 0) return { x: 0, y: 0 };
        const v = (q) => ({ x: Math.cos(q.ang * Math.PI / 180), y: Math.sin(q.ang * Math.PI / 180) });
        const now = v(p[i]), k = MG.clamp((t - p[i].t) / 0.7, 0, 1), old = i && p[i].t - p[i - 1].t < 20 ? v(p[i - 1]) : { x: 0, y: 0 };
        return { x: MG.lerp(old.x, now.x, k), y: MG.lerp(old.y, now.y, k) };
    }

    move(dt, t) {
        const r = this.ring, C = MG.CFG;
        const L = this.spec.lesson, taught = L && t < this.spec.from;
        const d = taught ? (t > L.start && t < L.end ? C.lesson.drift : 0)
            : this.spec.drift * MG.clamp((t - this.spec.from) / 1.5 + (L || this.layer === 0 ? 0 : 1), 0, 1) * (this.caving ? C.cave.drift : 1);
        if (!this.spec.drift) {
            r.x *= Math.exp(-4 * dt); r.y *= Math.exp(-4 * dt); r.vx = r.vy = 0; r.out = false;
            return;
        }
        const p = this.pull(t);
        const len = Math.hypot(this.keys.x, this.keys.y) || 1;
        const tx = p.x * d + this.keys.x / len * C.playerSpeed, ty = p.y * d + this.keys.y / len * C.playerSpeed;
        const k = 1 - Math.exp(-6 * dt);
        r.px = p.x; r.py = p.y;
        r.vx += (tx - r.vx) * k; r.vy += (ty - r.vy) * k;
        r.x += r.vx * dt; r.y += r.vy * dt;
        const far = Math.hypot(r.x, r.y), most = C.safeRadius + 25;
        if (far > most) { r.x *= most / far; r.y *= most / far; }
        const out = far > C.safeRadius;
        if (out && !r.out) this.on('outside', {});
        if (out && (!r.out || taught)) r.nextDrain = t + 0.35;
        r.out = out;
        if (taught && far > 40) r.away = true;
        else if (taught && far < 16 && r.away) { r.away = false; this.on('steered', {}); }
        if (out && t >= r.nextDrain && !this.over) {
            r.nextDrain = t + C.drainEvery;
            this.damage(C.damage.drain, 'drain', t);
        }
    }

    result() {
        const s = this.stats, o = s.offs;
        return {
            score: Math.round(this.score), layer: this.chart.layers[Math.max(0, this.layer)].index + 1, time: this.t,
            accuracy: s.spots ? s.hits / s.spots : 0, hits: s.hits, cores: s.cores, best: s.best, misses: s.misses,
            offset: o.length ? o.slice().sort((a, b) => a - b)[o.length >> 1] : 0,
        };
    }
};

MG.steer = (x, y) => 5 + (x + 1) + 3 * (y + 1);

MG.terms = (p, wanted, easy) => {
    const C = MG.CFG, first = !p.played, tutorial = !!wanted || first;
    return { first, tutorial, easy: !!easy, from: tutorial ? 0 : C.startLayer - 1, known: p.known.slice(), factor: first ? 1 : Math.min(tutorial ? C.tutorialScore : 1, easy ? C.easyScore : 1) };
};
MG.run = (track, seed, terms, on) => new MG.Game(new MG.Chart(track, seed, MG.plan(terms.from, terms.known, terms.easy), terms.from), on, { factor: terms.factor });

MG.learn = (p, game) => {
    const met = (l) => (l.spec.rule === 'cave' ? game.chart.caves.some((q) => q.end < game.t) : game.t - l.spec.from > 7);
    for (const l of game.chart.layers) if (l.spec.rule && met(l) && !p.known.includes(l.spec.rule)) p.known.push(l.spec.rule);
    if (game.over || game.t > 20) p.played = true;
};

MG.replay = function* (game, log, steps) {
    const to = function* (n) { while (game.n < n && !game.over) { game.step(++game.n / MG.CFG.rate); if (game.n % 4000 === 0) yield; } };
    for (let i = 0; i < log.length; i += 3) {
        const [n, what, off] = [log[i], log[i + 1], log[i + 2]];
        if (![n, what, off].every(Number.isInteger) || n < game.n || n > steps || what < 0 || what > 13 || off < -MG.CFG.lateMost * 1e4 || off > 1e4 / MG.CFG.rate + 1) return false;
        yield* to(n);
        if (game.over) return false;
        game.act(what, game.t + off / 1e4);
    }
    yield* to(steps);
    return game.n === steps;
};
