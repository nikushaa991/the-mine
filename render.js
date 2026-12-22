'use strict';

(() => {
    const RAD = Math.PI / 180, TAU = Math.PI * 2;
    const COL = { l: '#ff9f43', lHi: '#ffc27d', r: '#4aa8ff', rHi: '#9bd0ff', turn: '#5ff0b0', red: '#e0656a', ink: '#fffdf6', dark: '#0d1322' };
    const TRACK = [202, 278], LANE = [[238, 280], [200, 242]], TWO = [200, 280], BADGE = 314, GAUGE = 158;
    const ORE = ['#b9a98c', '#e3c268', '#8fa3b5', '#5fae8b', '#c0653f', '#9b8ad6', '#dcd8cc', '#c7505a'];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const ang = (deg) => (deg - 90) * RAD;

    const sector = (c, r0, r1, a0, a1) => { c.beginPath(); c.arc(0, 0, r1, ang(a0), ang(a1)); c.arc(0, 0, r0, ang(a1), ang(a0), true); c.closePath(); };
    const spot = (r, deg) => [Math.cos(ang(deg)) * r, Math.sin(ang(deg)) * r];

    const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const glowOf = (rgb) => {
        const c = canvas(128, 128), g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        q.addColorStop(0, `rgba(${rgb},0.9)`); q.addColorStop(0.35, `rgba(${rgb},0.35)`); q.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = q; g.fillRect(0, 0, 128, 128);
        return c;
    };

    class Rock {
        constructor(color) {
            this.color = color;
            this.img = canvas(320, 320);
            const g = this.g = this.img.getContext('2d');
            g.translate(160, 160);
            const n = 11, out = [], mid = [];
            for (let i = 0; i < n; i++) {
                const a = i / n * TAU + rnd(-0.14, 0.14), r = rnd(92, 112), b = a + rnd(0.1, 0.4), q = rnd(44, 66);
                out.push([Math.cos(a) * r, Math.sin(a) * r]); mid.push([Math.cos(b) * q, Math.sin(b) * q]);
            }
            const top = [rnd(-12, 12), rnd(-14, 6)];
            const face = (...p) => {
                const x = p.reduce((s, v) => s + v[0], 0) / p.length, y = p.reduce((s, v) => s + v[1], 0) / p.length;
                const l = MG.clamp(35 - (x * 0.10 + y * 0.17) + rnd(-5, 5), 14, 60);
                g.beginPath(); p.forEach((v, i) => (i ? g.lineTo(...v) : g.moveTo(...v))); g.closePath();
                g.fillStyle = g.strokeStyle = `hsl(28, 9%, ${l}%)`; g.lineWidth = 1; g.fill(); g.stroke();
            };
            for (let i = 0; i < n; i++) { const j = (i + 1) % n; face(out[i], out[j], mid[i]); face(out[j], mid[i], mid[j]); face(mid[i], mid[j], top); }
            for (let i = 0; i < 9; i++) {
                const a = rnd(0, TAU), r = rnd(18, 84), x = Math.cos(a) * r, y = Math.sin(a) * r, s = rnd(5, 12), k = 5;
                g.beginPath();
                for (let j = 0; j < k; j++) { const b = j / k * TAU + rnd(-0.3, 0.3), q = s * rnd(0.7, 1.2); g.lineTo(x + Math.cos(b) * q, y + Math.sin(b) * q); }
                g.closePath(); g.fillStyle = color; g.globalAlpha = 0.9; g.fill();
                g.globalAlpha = 0.45; g.fillStyle = '#fff'; g.beginPath(); g.arc(x - s * 0.25, y - s * 0.3, s * 0.3, 0, TAU); g.fill(); g.globalAlpha = 1;
            }
            this.hits = 0; this.punch = 0; this.born = 0;
        }
        crack(deg, big) {
            const g = this.g, a = ang(deg);
            this.hits += big ? 2 : 1; this.punch = big ? 1.5 : 1;
            for (let k = 0; k < (big ? 3 : 2); k++) {
                let b = a + Math.PI + rnd(-0.5, 0.5), x = Math.cos(a) * rnd(86, 100), y = Math.sin(a) * rnd(86, 100);
                const pts = [[x, y]];
                for (let i = 0; i < 5; i++) { b += rnd(-0.6, 0.6); const s = rnd(9, 22); x += Math.cos(b) * s; y += Math.sin(b) * s; if (Math.hypot(x, y) < 96) pts.push([x, y]); }
                const line = (o, style, w) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] + o, p[1] + o) : g.moveTo(p[0] + o, p[1] + o))); g.strokeStyle = style; g.lineWidth = w; g.stroke(); };
                line(1.5, 'rgba(255,240,215,0.25)', 1.5); line(0, 'rgba(8,8,12,0.9)', big ? 3.4 : 2.4);
            }
        }
    }

    const mouse = (c, x, y, btn, color, s = 1) => {
        c.save(); c.translate(x, y); c.scale(s, s);
        c.beginPath(); c.roundRect(-9, -13, 18, 26, 9); c.fillStyle = COL.dark; c.fill();
        c.save(); c.clip();
        if (btn === 2) { c.fillStyle = COL.l; c.fillRect(-9, -13, 9, 12); c.fillStyle = COL.r; c.fillRect(0, -13, 9, 12); } else { c.fillStyle = color; c.fillRect(btn ? 0 : -9, -13, 9, 12); }
        c.restore();
        c.beginPath(); c.roundRect(-9, -13, 18, 26, 9); c.moveTo(0, -13); c.lineTo(0, -1); c.moveTo(-9, -1); c.lineTo(9, -1);
        c.strokeStyle = COL.ink; c.lineWidth = 1.8; c.stroke();
        c.restore();
    };

    MG.Renderer = class {
        constructor(stage, wall) {
            this.stage = stage; this.wall = wall;
            this.c = stage.getContext('2d');
            this.bits = []; this.pops = []; this.rings = []; this.falls = [];
            this.shake = 0; this.flash = 0; this.lostPulse = 0; this.quake = 0;
            this.glow = glowOf('255,226,150');
            this.setLayer(0);
            this.rock = new Rock(ORE[0]);
            this.resize();
        }

        resize() {
            const d = Math.min(2, window.devicePixelRatio || 1), w = window.innerWidth, h = window.innerHeight;
            this.stage.width = Math.round(w * d); this.stage.height = Math.round(h * d);
            this.scale = Math.min(w / 1180, h / 1080) * d;
            this.w = this.stage.width; this.h = this.stage.height;
            this.paintWall(w, h);
        }

        setLayer(i) { this.ore = ORE[i % ORE.length]; }

        paintWall(w, h) {
            const c = this.wall, g = c.getContext('2d');
            c.width = w; c.height = h;
            const r = MG.rng(11), step = 92, cols = Math.ceil(w / step) + 2, rows = Math.ceil(h / step) + 2, P = [];
            for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) P.push([(x - 0.7 + (r() - 0.5) * 0.75) * step, (y - 0.7 + (r() - 0.5) * 0.75) * step]);
            const tri = (a, b, d) => {
                const x = (a[0] + b[0] + d[0]) / 3, y = (a[1] + b[1] + d[1]) / 3;
                const far = Math.hypot((x - w / 2) / w, (y - h * 0.46) / h) * 1.7;
                const k = MG.clamp(far * 1.25, 0, 1), l = Math.max(0.35, 1.05 - far * 0.75 + (r() - 0.5) * 0.34);
                g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...d); g.closePath();
                g.fillStyle = g.strokeStyle = `rgb(${[[58, 15], [47, 20], [38, 32]].map(([p, q]) => Math.round(MG.lerp(p, q, k) * l)).join()})`; g.fill(); g.stroke();
            };
            for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
                const i = y * (cols + 1) + x, a = P[i], b = P[i + 1], d = P[i + cols + 1], e = P[i + cols + 2];
                if (r() < 0.5) { tri(a, b, d); tri(b, e, d); } else { tri(a, b, e); tri(a, e, d); }
            }
        }

        on(type, e, game) {
            const n = e.note, T = MG.T;
            if (type === 'hit') {
                const lane = LANE[n.btn], r = n.both ? 240 : (lane[0] + lane[1]) / 2, [x, y] = spot(r, n.th), big = e.core || n.both;
                this.chips(x, y, n.btn ? COL.r : COL.l, e.core ? 16 : 9, big ? 1.35 : 1);
                if (n.both) this.chips(x, y, COL.r, 12, 1.35);
                this.rings.push({ x, y, t: 0, life: big ? 0.42 : 0.28, r: n.both ? 118 : e.core ? 92 : 58, color: e.core ? '#ffe6a8' : n.both ? COL.ink : n.btn ? COL.rHi : COL.lHi });
                if (big) this.shake = Math.max(this.shake, n.both ? 5 : 3);
                this.flash = 1;
                this.pop(`+${e.pts}`, n.th, e.core ? '#ffe6a8' : COL.ink, e.core ? 32 : 24);
                this.rock.crack(n.th, big);
                if (this.rock.hits >= 16) this.breakRock();
            } else if (type === 'holdEnd') {
                const end = n.th + Math.sign(n.v) * n.span, [x, y] = spot(LANE[n.btn][0] + 20, end);
                this.chips(x, y, n.btn ? COL.r : COL.l, 14, 1.2);
                this.pop(`+${e.pts}`, end, COL.ink, 28);
                this.rock.crack(end, true);
                if (this.rock.hits >= 16) this.breakRock();
            } else if (type === 'caveEnd') { if (e.clean) this.pop(`${T('escaped')} +${e.pts.toLocaleString('en-US')}`, 0, '#ffe6a8', 38); }
            else if (type === 'cave') this.shake = 8;
            else if (type === 'miss') this.pop(T(e.why), n.th, '#ffb3ad', 24);
            else if (type === 'holdBreak') this.pop(T('letGo'), n.th, '#ffb3ad', 24);
            else if (type === 'later') this.pop(T('later'), game.chart.theta(e.t), COL.turn, 24);
            else if (type === 'steered') this.pop(T('good'), 0, COL.turn, 32);
            else if (type === 'empty') this.pop(T('empty'), game.chart.theta(e.t), '#ffb3ad', 22);
            else if (type === 'hurt') { this.shake = Math.max(this.shake, e.why === 'drain' ? 2 : 7); this.lostPulse = 1; }
            else if (type === 'layer') { this.setLayer(e.layer.index); if (!e.first) { this.breakRock(); this.shake = 6; } }
            else if (type === 'won') { this.breakRock(); this.shake = 8; }
            else if (type === 'over') { this.breakRock(); this.shake = 20; this.dying = 0; }
        }

        breakRock() {
            for (let i = 0; i < 22; i++) {
                const a = rnd(0, TAU), r = rnd(10, 90), v = rnd(140, 420);
                this.bits.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, a: rnd(0, 6), w: rnd(-7, 7), s: rnd(8, 24), t: 0, life: rnd(0.5, 0.95), color: i % 3 ? `hsl(28, 9%, ${rnd(22, 46)}%)` : this.rock.color, k: 3 + (i % 3) });
            }
            this.rock = new Rock(this.ore);
        }
        chips(x, y, color, n, power) {
            const base = Math.atan2(y, x);
            for (let i = 0; i < n; i++) {
                const a = base + rnd(-1.1, 1.1), v = rnd(120, 430) * power;
                this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, a: rnd(0, 6), w: rnd(-10, 10), s: rnd(3, 9) * power, t: 0, life: rnd(0.28, 0.6), color: i % 3 ? color : 'hsl(28, 10%, 52%)', k: 3 + (i % 3) });
            }
            if (this.bits.length > 260) this.bits.splice(0, this.bits.length - 260);
        }
        pop(text, th, color, size) { this.pops.push({ text, th, color, size, t: 0 }); if (this.pops.length > 7) this.pops.shift(); }
        clear() { this.bits = []; this.pops = []; this.rings = []; this.falls = []; this.shake = 0; this.quake = 0; this.wall.style.transform = ''; this.dying = null; this.lostPulse = 0; this.setLayer(0); this.rock = new Rock(ORE[0]); }

        wipe() { this.c.setTransform(1, 0, 0, 1, 0, 0); this.c.clearRect(0, 0, this.w, this.h); }

        draw(t, game, dt) {
            const c = this.c, ring = game.ring, chart = game.chart, spec = game.spec;
            this.wipe();
            c.setTransform(this.scale, 0, 0, this.scale, this.w / 2, this.h / 2 + 22 * this.scale);
            this.shake *= Math.exp(-9 * dt);
            this.flash *= Math.exp(-11 * dt);
            this.lostPulse *= Math.exp(-5 * dt);
            if (this.dying != null) this.dying += dt;

            this.cavein(t, game, dt);
            const zoneNear = spec.drift ? MG.clamp((Math.hypot(ring.x, ring.y) / MG.CFG.safeRadius - 0.45) / 0.55, 0, 1) : 0;
            if (spec.drift) { this.zone(game, zoneNear, t); this.home(game, t); }

            c.save();
            c.translate(ring.x + rnd(-1, 1) * this.shake, ring.y + rnd(-1, 1) * this.shake);
            c.scale(MG.CFG.size, MG.CFG.size);
            if (this.dying != null) c.globalAlpha = MG.clamp(1 - this.dying / 1.6, 0, 1);

            const th = chart.theta(t), v = chart.speed(t);
            this.dir = v;
            this.track(t, game);
            this.gauge(t, game);
            this.drawRock(dt, game);
            this.spots(t, game, th, v);
            this.hand(t, game, th, v);
            this.effects(dt);
            c.restore();
            if (spec.drift) this.keysHint(game, zoneNear, t);
        }

        cavein(t, game, dt) {
            const c = this.c, q = game.cave, V = MG.CFG.cave;
            const want = !q || this.dying != null ? 0 : t < q.start ? 0.15 + 0.4 * MG.clamp(1 - (q.start - t) / V.warn, 0, 1) : t < q.end ? 1 : 0;
            this.quake += (want - this.quake) * (1 - Math.exp(-(want > this.quake ? 6 : 2.5) * dt));
            if (this.quake < 0.01 && !this.falls.length) { if (this.wall.style.transform) this.wall.style.transform = ''; return; }
            const k = this.quake, w = this.w / this.scale, h = this.h / this.scale, top = -h / 2 - 22;
            this.wall.style.transform = `translate(${(rnd(-3, 3) * k).toFixed(1)}px, ${(rnd(-3, 3) * k).toFixed(1)}px) scale(1.012)`;
            const dust = c.createLinearGradient(0, top, 0, top + h * 0.75);
            dust.addColorStop(0, `rgba(168, 134, 96, ${0.34 * k})`); dust.addColorStop(1, 'rgba(168, 134, 96, 0)');
            c.fillStyle = dust; c.fillRect(-w / 2, top, w, h * 0.75);
            if (k > 0.05 && Math.random() < 34 * k * dt) {
                const s = rnd(7, 15) + (Math.random() < 0.25 ? rnd(10, 26) * k : 0);
                this.falls.push({ x: rnd(-w / 2, w / 2), y: top - 40, v: rnd(80, 260), s, a: rnd(0, 6), w: rnd(-4, 4), k: 5 + Math.floor(rnd(0, 3)), color: `hsl(28, 13%, ${rnd(17, 34)}%)` });
            }
            for (const f of this.falls) {
                f.v += 1500 * dt; f.y += f.v * dt; f.a += f.w * dt;
                c.save(); c.translate(f.x, f.y); c.rotate(f.a); c.beginPath();
                for (let i = 0; i < f.k; i++) { const p = i / f.k * TAU, r = f.s * (i % 2 ? 0.8 : 1); c.lineTo(Math.cos(p) * r, Math.sin(p) * r); }
                c.closePath(); c.fillStyle = f.color; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(0, 0, 0, 0.45)'; c.stroke(); c.restore();
            }
            this.falls = this.falls.filter((f) => f.y < h / 2 + 60);
        }

        track(t, game) {
            const c = this.c, chart = game.chart;
            c.beginPath(); c.arc(0, 0, (TRACK[0] + TRACK[1]) / 2, 0, TAU);
            c.lineWidth = TRACK[1] - TRACK[0]; c.strokeStyle = 'rgba(13, 18, 32, 0.86)'; c.stroke();
            const b = this.beatPhase(chart, t), lift = Math.exp(-b * 5);
            for (const [r, a] of [[TRACK[0], 0.24], [TRACK[1], 0.3 + 0.5 * lift]]) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.lineWidth = 2 + (r === TRACK[1] ? 2.5 * lift : 0); c.strokeStyle = `rgba(233, 227, 210, ${a})`; c.stroke(); }
            c.beginPath(); c.arc(0, 0, 240, 0, TAU); c.lineWidth = 1; c.strokeStyle = 'rgba(233, 227, 210, 0.12)'; c.stroke();
            if (game.shielded(t)) {
                const left = (game.shieldUntil - t) / MG.CFG.shield.duration, k = 0.5 + 0.5 * Math.sin(t * 14);
                c.beginPath(); c.arc(0, 0, 240, 0, TAU); c.lineWidth = 78; c.strokeStyle = `rgba(205, 225, 255, ${0.10 + 0.07 * k})`; c.stroke();
                c.beginPath(); c.arc(0, 0, 287, ang(0), ang(360 * left)); c.lineWidth = 6; c.strokeStyle = '#dcebff'; c.stroke();
            } else if (game.cave && t < game.cave.end) {
                const q = game.cave, left = t < q.start ? 1 - (q.start - t) / MG.CFG.cave.warn : (q.end - t) / (q.end - q.start);
                c.beginPath(); c.arc(0, 0, 287, ang(0), ang(360 * MG.clamp(left, 0, 1))); c.lineWidth = 6; c.strokeStyle = t < q.start && t * 5 % 1 < 0.4 ? 'rgba(255, 207, 92, 0.45)' : '#ffcf5c'; c.stroke();
            }
        }
        beatPhase(chart, t) {
            const n = chart.track.bars * 4, u = Math.max(0, t) + chart.track.start, b = chart.track.beats;
            let i = MG.clamp(this.beat || 0, 0, n - 1);
            while (i > 0 && b[i] > u) i--;
            while (i < n - 1 && b[i + 1] <= u) i++;
            this.beat = i;
            return MG.clamp((u - b[i]) / (b[i + 1] - b[i]), 0, 1);
        }

        gauge(t, game) {
            const c = this.c, k = game.hp / MG.CFG.health;
            c.lineCap = 'butt';
            c.beginPath(); c.arc(0, 0, GAUGE, 0, TAU); c.lineWidth = 13; c.strokeStyle = 'rgba(13, 18, 32, 0.8)'; c.stroke();
            const col = game.shielded(t) ? '#dcebff' : k > 0.5 ? '#5ec46a' : k > 0.25 ? '#e8b04a' : '#ef5f5f';
            if (k > 0) { c.beginPath(); c.arc(0, 0, GAUGE, ang(0), ang(360 * k)); c.lineWidth = 8 + 5 * this.lostPulse; c.strokeStyle = col; c.stroke(); }
        }

        drawRock(dt, game) {
            const c = this.c, r = this.rock;
            r.punch *= Math.exp(-13 * dt); r.born = Math.min(1, r.born + dt * 4);
            if (this.dying != null) return;
            const s = (1 - Math.pow(1 - r.born, 3)) * (1 - 0.07 * r.punch);
            c.drawImage(r.img, -160 * s, -160 * s, 320 * s, 320 * s);
            if (game.streak > 1) {
                c.font = "700 58px Montserrat, 'Segoe UI', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle';
                c.lineWidth = 9; c.lineJoin = 'round'; c.strokeStyle = 'rgba(10, 13, 22, 0.85)'; c.strokeText(game.streak, 0, 3); c.fillStyle = COL.ink; c.fillText(game.streak, 0, 3);
            }
        }

        spots(t, game, th, v) {
            const notes = game.chart.notes, list = [];
            const turn = game.chart.turns[game.turnAt], ahead = turn > t ? turn : Infinity;
            let nextSeen = false;
            for (let i = game.head; i < notes.length; i++) {
                const n = notes[i];
                if (n.show > t && n.t > t + 3) break;
                if (n.show > t || n.state === 1 || (n.state === 2 && t - n.done > 0.3)) continue;
                const ghost = n.t > ahead && n.state === 0, next = !ghost && !nextSeen && n.state === 0;
                if (next) nextSeen = true;
                if (ghost) n.ghost = t; else if (n.ghost && !n.freed) n.freed = t;
                list.push({ n, next, ghost });
            }
            for (let i = list.length - 1; i >= 0; i--) this.spot(list[i], t, game, th, v);
        }

        spot({ n, next, ghost }, t, game, th, v) {
            const c = this.c, [r0, r1] = n.both ? TWO : LANE[n.btn], main = n.btn ? COL.r : COL.l, hi = n.btn ? COL.rHi : COL.lHi;
            const dir = Math.sign(n.v), k = 1 - Math.pow(1 - MG.clamp((t - n.show) / 0.2, 0, 1), 3);
            if (ghost) return this.ghost(n, t, r0, r1, n.both ? COL.ink : hi, main, k);
            const fresh = n.freed ? 1 - MG.clamp((t - n.freed) / 0.28, 0, 1) : 0, grow = k * (1 + 0.45 * fresh * fresh);
            let alpha = Math.min(1, k * (next || n.state === 3 || fresh ? 1 : 0.8));
            if (n.state === 2) alpha *= 1 - (t - n.done) / 0.3;
            if (alpha <= 0.01) return;
            const live = n.state === 0 && t > n.t - n.pre && t < n.t + n.post;
            const m = (r0 + r1) / 2, h = (r1 - r0) / 2 * grow, a = m - h, b = m + h;
            c.save(); c.globalAlpha *= alpha; c.lineJoin = 'round';

            if (n.hold) {
                const e = n.th + dir * n.span, lo = Math.min(n.th, e), hiA = Math.max(n.th, e);
                sector(c, a + 7, b - 7, lo, hiA); c.fillStyle = n.state === 2 ? '#6b5a5a' : main; c.save(); c.globalAlpha *= 0.42; c.fill(); c.restore();
                c.strokeStyle = n.state === 2 ? '#8a7575' : hi; c.lineWidth = 2.5; c.stroke();
                if (n.state === 3) {
                    const from = n.th, to = dir > 0 ? MG.clamp(th, from, e) : MG.clamp(th, e, from);
                    if (Math.abs(to - from) > 0.2) { sector(c, a + 4, b - 4, Math.min(from, to), Math.max(from, to)); c.fillStyle = hi; c.fill(); }
                    if (Math.random() < 0.7) { const [x, y] = spot(m, th); this.chips(x, y, main, 1, 0.8); }
                }
                const [x0, y0] = spot(a - 3, e), [x1, y1] = spot(b + 3, e);
                c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineWidth = 7; c.lineCap = 'round'; c.strokeStyle = COL.ink; c.stroke(); c.lineCap = 'butt';
            }
            if (n.state !== 3) {
                const from = n.th - n.v * n.pre, to = n.turn ? n.th : n.th + n.w * n.post, p0 = Math.min(from, to), p1 = Math.max(from, to);
                const groove = (r) => { c.beginPath(); c.arc(0, 0, r, ang(p0 + 1.5), ang(p1 - 1.5)); c.lineWidth = 6; c.strokeStyle = 'rgba(10, 26, 54, 0.75)'; c.stroke(); };
                if (n.both) {
                    for (const [btn, q0, q1] of [[0, m, b], [1, a, m]]) {
                        sector(c, q0, q1, p0, p1);
                        c.fillStyle = n.state === 2 ? '#6b5a5a' : n.part && n.part.btn === btn ? COL.ink : live ? (btn ? COL.rHi : COL.lHi) : btn ? COL.r : COL.l; c.fill();
                    }
                    if (n.state !== 2) groove((a + m) / 2);
                    sector(c, a, b, p0, p1); c.lineWidth = 5; c.strokeStyle = n.state === 2 ? '#8a7575' : COL.ink; c.stroke();
                } else {
                    sector(c, a, b, p0, p1);
                    c.fillStyle = n.state === 2 ? '#6b5a5a' : live || fresh > 0.5 ? hi : main; c.fill();
                    c.lineWidth = 4; c.strokeStyle = n.turn ? COL.turn : n.state === 2 ? '#8a7575' : hi; c.stroke();
                    if (n.btn && n.state !== 2) groove(m);
                }
                if (n.core && n.state === 0) {
                    const q = n.coreHw * Math.abs(n.v), [gx, gy] = spot(m, n.th);
                    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= 0.55; c.drawImage(this.glow, gx - 46, gy - 46, 92, 92); c.restore();
                    sector(c, a - 5, b + 5, n.turn && dir < 0 ? n.th : n.th - q, n.turn && dir > 0 ? n.th : n.th + q); c.fillStyle = '#fff4cf'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#7a4a12'; c.stroke();
                }
                if (n.turn) this.turnMarks(n, dir, t);
            }
            if (n.state === 0) this.badge(n, main, n.first ? grow * (1.3 + 0.12 * Math.sin(t * 9)) : grow, dir);
            c.restore();
        }

        ghost(n, t, r0, r1, edge, main, k) {
            const c = this.c, [p0, p1] = MG.arc(n), mid = (r0 + r1) / 2, h = (r1 - r0) / 2 * 0.8 * k, [x, y] = spot(BADGE, n.th);
            c.save(); c.globalAlpha *= k; c.lineJoin = 'round';
            sector(c, mid - h, mid + h, p0, p1);
            c.save(); c.globalAlpha *= 0.1; c.fillStyle = main; c.fill(); c.restore();
            c.setLineDash([10, 8]); c.lineWidth = 3; c.strokeStyle = edge; c.save(); c.globalAlpha *= 0.75; c.stroke(); c.restore(); c.setLineDash([]);
            c.translate(x, y); c.rotate(n.th * RAD); c.scale(Math.sign(this.dir || 1) * -0.62, 0.62);
            c.beginPath(); c.arc(0, 0, 22, 0, TAU); c.fillStyle = 'rgba(13, 19, 34, 0.9)'; c.fill();
            c.beginPath(); c.moveTo(-12, 11); c.lineTo(3, 11); c.arc(3, 0, 11, Math.PI / 2, -Math.PI / 2, true); c.lineTo(-5, -11); c.lineWidth = 5; c.strokeStyle = COL.turn; c.stroke();
            c.beginPath(); c.moveTo(-3, -21); c.lineTo(-3, -1); c.lineTo(-16, -11); c.closePath(); c.fillStyle = COL.turn; c.fill();
            c.restore();
        }

        turnMarks(n, dir, t) {
            const c = this.c, [x0, y0] = spot(TRACK[0] - 8, n.th), [x1, y1] = spot(TRACK[1] + 8, n.th);
            c.lineCap = 'round';
            c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineWidth = 17; c.strokeStyle = COL.dark; c.stroke(); c.lineWidth = 11; c.strokeStyle = COL.turn; c.stroke();
            const r = n.btn ? 260 : 220, run = (t * 1.6) % 1;
            c.lineWidth = 5; c.lineJoin = 'miter';
            for (let k = 0; k < 3; k++) {
                const at = n.th - dir * (6 + (k + run) * 6.5), fade = Math.sin(Math.PI * MG.clamp((k + run) / 3, 0, 1));
                const [px, py] = spot(r, at - dir * 2.6), [ax, ay] = spot(r - 11, at), [bx, by] = spot(r + 11, at);
                c.save(); c.globalAlpha *= fade; c.beginPath(); c.moveTo(ax, ay); c.lineTo(px, py); c.lineTo(bx, by); c.strokeStyle = COL.turn; c.stroke(); c.restore();
            }
            c.lineCap = 'butt';
        }

        badge(n, main, grow, dir) {
            const c = this.c, [x, y] = spot(BADGE, n.th), edge = n.turn ? COL.turn : n.both ? COL.ink : main;
            c.save(); c.translate(x, y); c.scale(grow, grow);
            c.beginPath(); c.arc(0, 0, 23, 0, TAU); c.fillStyle = 'rgba(13, 19, 34, 0.94)'; c.fill(); c.lineWidth = 3; c.strokeStyle = edge; c.stroke();
            mouse(c, 0, n.hold ? -3 : 0, n.both ? 2 : n.btn, main, n.hold ? 0.8 : n.both ? 1.15 : 1);
            if (n.hold) { c.fillStyle = COL.ink; c.fillRect(-10, 11, 20, 4); }
            if (n.turn) {
                c.rotate(n.th * RAD); c.scale(-dir, 1);
                c.beginPath(); c.arc(0, 0, 31, -Math.PI * 0.86, -Math.PI * 0.2); c.lineWidth = 5; c.strokeStyle = COL.turn; c.stroke();
                const ex = Math.cos(-Math.PI * 0.2) * 31, ey = Math.sin(-Math.PI * 0.2) * 31;
                c.beginPath(); c.moveTo(ex - 11, ey - 2); c.lineTo(ex + 9, ey - 5); c.lineTo(ex + 3, ey + 13); c.closePath(); c.fillStyle = COL.turn; c.fill();
            }
            c.restore();
        }

        hand(t, game, th, v) {
            const c = this.c, dir = Math.sign(v);
            c.save();
            for (let i = 0; i < 9; i++) { sector(c, TRACK[0] + 3, TRACK[1] - 3, Math.min(th - dir * i * 4, th - dir * (i + 1) * 4), Math.max(th - dir * i * 4, th - dir * (i + 1) * 4)); c.fillStyle = `rgba(255, 253, 246, ${0.17 * (1 - i / 9)})`; c.fill(); }
            c.rotate(th * RAD);
            c.fillStyle = '#7b5a3c'; c.strokeStyle = 'rgba(10, 10, 14, 0.85)'; c.lineWidth = 2;
            c.beginPath(); c.roundRect(-6, -184, 12, 74, 4); c.fill(); c.stroke();
            c.beginPath(); c.moveTo(-40, -168); c.quadraticCurveTo(0, -208, 40, -168); c.quadraticCurveTo(0, -187, -40, -168); c.closePath();
            c.fillStyle = '#c3c9d2'; c.fill(); c.stroke();
            const w = 4 + 3 * this.flash;
            c.lineCap = 'round';
            c.beginPath(); c.moveTo(0, -196); c.lineTo(0, -286); c.lineWidth = w + 5; c.strokeStyle = 'rgba(8, 10, 18, 0.9)'; c.stroke();
            c.lineWidth = w; c.strokeStyle = '#ffffff'; c.stroke();
            c.beginPath(); c.moveTo(dir * 14, -291); c.lineTo(dir * -4, -300); c.lineTo(dir * -4, -282); c.closePath(); c.fillStyle = '#fff'; c.strokeStyle = 'rgba(8, 10, 18, 0.9)'; c.lineWidth = 2; c.stroke(); c.fill();
            c.restore();
        }

        effects(dt) {
            const c = this.c;
            for (const r of this.rings) { r.t += dt; const k = r.t / r.life; if (k >= 1) continue; c.beginPath(); c.arc(r.x, r.y, r.r * (1 - Math.pow(1 - k, 3)), 0, TAU); c.lineWidth = 7 * (1 - k); c.strokeStyle = r.color; c.save(); c.globalAlpha *= 1 - k; c.stroke(); c.restore(); }
            this.rings = this.rings.filter((r) => r.t < r.life);
            for (const b of this.bits) {
                b.t += dt; b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
                const k = 1 - b.t / b.life; if (k <= 0) continue;
                c.save(); c.globalAlpha *= Math.min(1, k * 2.2); c.translate(b.x, b.y); c.rotate(b.a);
                c.beginPath(); for (let i = 0; i < b.k; i++) { const q = i / b.k * TAU, s = b.s * (i % 2 ? 0.75 : 1); c.lineTo(Math.cos(q) * s, Math.sin(q) * s); } c.closePath(); c.fillStyle = b.color; c.fill(); c.restore();
            }
            this.bits = this.bits.filter((b) => b.t < b.life);
            c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
            for (const p of this.pops) {
                p.t += dt; const k = p.t / 0.75; if (k >= 1) continue;
                const [x, y] = spot(350 + 14 * k, p.th);
                c.save(); c.globalAlpha *= Math.min(1, (1 - k) * 2.5); c.font = `700 ${p.size}px Montserrat, 'Noto Sans Georgian', 'Segoe UI', sans-serif`;
                c.lineWidth = 6; c.strokeStyle = 'rgba(10, 13, 22, 0.88)'; c.strokeText(p.text, x, y); c.fillStyle = p.color; c.fillText(p.text, x, y); c.restore();
            }
            this.pops = this.pops.filter((p) => p.t < 0.75);
        }

        zone(game, near, t) {
            const c = this.c, r = game.ring, R = MG.CFG.safeRadius + 286 * MG.CFG.size, side = Math.atan2(r.y, r.x), blink = r.out ? 0.6 + 0.4 * Math.sin(t * 18) : 1;
            c.save();
            c.beginPath(); c.arc(0, 0, R, ang(13), ang(347)); c.setLineDash([18, 14]); c.lineWidth = 3; c.strokeStyle = 'rgba(233, 227, 210, 0.3)'; c.stroke(); c.setLineDash([]);
            if (near > 0) {
                const w = 0.25 + 0.55 * near;
                c.beginPath(); c.arc(0, 0, R, side - w, side + w); c.lineWidth = 4 + 7 * near; c.lineCap = 'round'; c.globalAlpha = near * blink;
                c.strokeStyle = `rgb(239, ${Math.round(MG.lerp(190, 85, near))}, ${Math.round(MG.lerp(110, 85, near))})`; c.stroke(); c.globalAlpha = 1;
            }
            const p = game.pull(t), len = Math.hypot(p.x, p.y);
            if (len > 0.1) {
                const a = Math.atan2(p.y, p.x), d = game.spec.drift;
                c.rotate(a); c.strokeStyle = 'rgba(233, 227, 210, 0.5)'; c.lineWidth = 3; c.lineCap = 'round';
                for (let i = 0; i < 16; i++) { const y = ((i * 137) % 1000) - 500, x = ((i * 271 + t * (d * 2.4 + 120)) % 1300) - 650; c.globalAlpha = 0.5 * len * Math.sin(Math.PI * (x + 650) / 1300); c.beginPath(); c.moveTo(x, y); c.lineTo(x + 24 + d * 0.25, y); c.stroke(); }
            }
            c.restore();
        }

        keysHint(game, near, t) {
            const c = this.c, r = game.ring, L = game.spec.lesson, far = Math.hypot(r.x, r.y);
            const lesson = L ? MG.clamp(Math.min(t - L.start + 0.6, game.spec.from - 0.2 - t) / 0.3, 0, 1) : 0;
            const seen = lesson || (L ? MG.clamp((far - 40) / 40, 0, 1) : near < 0.15 ? 0 : MG.clamp(near * 2, 0, 1));
            if (!seen) return;
            const p = lesson && t > L.start && t < L.end ? game.pull(t) : { x: 0, y: 0 }, slack = lesson ? 26 : 0.38 * far;
            const way = (at, pull) => (Math.abs(at) > slack ? -Math.sign(at) : Math.abs(pull) > 0.5 ? -Math.sign(pull) : 0), wx = way(r.x, p.x), wy = way(r.y, p.y);
            c.save(); c.translate(r.x, r.y); c.globalAlpha = seen; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
            const need = [];
            if (lesson) { c.beginPath(); c.arc(0, 0, 150 * MG.CFG.size, 0, TAU); c.fillStyle = 'rgba(13, 19, 34, 0.88)'; c.fill(); }
            for (const [key, kx, ky] of [['W', 0, -1], ['A', -1, 0], ['S', 0, 1], ['D', 1, 0]]) {
                const lit = kx ? kx === wx : ky === wy, down = kx ? game.keys.x === kx : game.keys.y === ky, s = lesson ? 60 : 50, push = lit ? 5 + 5 * Math.sin(t * 9) : 0;
                if (lit) need.push(key);
                if (!lit && !lesson) continue;
                const [x, y] = lesson ? [kx * 68, ky < 0 ? -36 : 32] : [kx * 130, ky * 130];
                c.save(); c.translate(x + kx * push, y + ky * push);
                c.beginPath(); c.roundRect(-s / 2, -s / 2, s, s, 8);
                c.fillStyle = down && (lit || !lesson) ? COL.turn : lit ? '#e0b94f' : down ? '#ef5f5f' : 'rgba(40, 50, 74, 0.95)'; c.fill();
                c.lineWidth = lit ? 4 : 2; c.strokeStyle = lit ? COL.ink : 'rgba(233, 227, 210, 0.45)'; c.stroke();
                c.font = `700 ${s * 0.55}px Montserrat, 'Segoe UI', sans-serif`; c.fillStyle = lit || down ? '#141c30' : 'rgba(255, 253, 246, 0.75)'; c.fillText(key, 0, 2);
                if (lit && lesson) {
                    const d = s / 2 + 20;
                    c.beginPath(); c.moveTo(kx * (d + 12), ky * (d + 12)); c.lineTo(kx * d - ky * 15, ky * d + kx * 15); c.lineTo(kx * d + ky * 15, ky * d - kx * 15); c.closePath(); c.fillStyle = '#e0b94f'; c.fill();
                }
                c.restore();
            }
            if (lesson) {
                const line = t >= L.end ? MG.T('ready') : need.length ? MG.T('press', need.join(' + ')) : game.keys.x || game.keys.y ? MG.T('letUp') : t > L.start ? MG.T('good') : '';
                c.font = "700 30px Montserrat, 'Noto Sans Georgian', 'Segoe UI', sans-serif"; c.fillStyle = COL.ink; c.fillText(line, 0, -120);
            }
            c.restore();
        }

        home(game, t) {
            const c = this.c, r = game.ring, far = Math.hypot(r.x, r.y), k = MG.clamp((far - 14) / 40, 0, 1);
            if (!game.spec.lesson || !k) return;
            c.save(); c.globalAlpha = k; c.strokeStyle = '#e0b94f'; c.lineWidth = 5; c.setLineDash([22, 16]); c.lineDashOffset = -t * 40;
            c.beginPath(); c.arc(0, 0, 286 * MG.CFG.size, 0, TAU); c.stroke(); c.restore();
        }
    };

    const svg = (inner) => `<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="48" fill="#0d1322" stroke="rgba(233,227,210,.25)" stroke-width="2"/>${inner}</svg>`;
    const arc = (r, a0, a1, w, col, extra = '') => { const p = (a) => `${(Math.cos(ang(a)) * r).toFixed(1)} ${(Math.sin(ang(a)) * r + 14).toFixed(1)}`; return `<path d="M${p(a0)} A${r} ${r} 0 0 1 ${p(a1)}" fill="none" stroke="${col}" stroke-width="${w}" ${extra}/>`; };
    const line = '<path d="M0 -44 V-14" stroke="#fff" stroke-width="4" stroke-linecap="round"/>';
    const mice = (btn, col, y = 22) => `<g transform="translate(0 ${y})"><clipPath id="m${btn}"><rect x="-9" y="-13" width="18" height="26" rx="9"/></clipPath><rect x="${btn ? 0 : -9}" y="-13" width="9" height="12" fill="${col}" clip-path="url(#m${btn})"/><rect x="-9" y="-13" width="18" height="26" rx="9" fill="none" stroke="#fffdf6" stroke-width="2"/><path d="M-9 -1 H9 M0 -13 V-1" stroke="#fffdf6" stroke-width="2"/></g>`;
    MG.ICONS = {
        base: svg(arc(42, -30, 30, 17, COL.l) + line + mice(0, COL.l)),
        core: svg(arc(42, -36, 36, 17, COL.l) + arc(42, -9, 9, 22, '#fff4cf') + mice(0, COL.l)),
        rmb: svg(arc(42, -30, 30, 17, COL.r) + arc(42, -27, 27, 3, '#0a1a36') + line + mice(1, COL.r)),
        turn: svg(arc(42, -30, 30, 17, COL.l) + '<path d="M0 -44 V-12" stroke="#5ff0b0" stroke-width="6"/><path d="M22 26 H-18 M-6 12 L-20 26 L-6 40" fill="none" stroke="#5ff0b0" stroke-width="7"/>'),
        hold: svg(arc(42, -52, 52, 15, COL.l, 'opacity=".5"') + arc(42, -52, -30, 17, COL.l) + arc(42, 48, 53, 26, '#fffdf6') + mice(0, COL.l, 18) + '<rect x="-12" y="36" width="24" height="4" fill="#fffdf6"/>'),
        steer: svg([['W', 0, -14], ['A', -25, 11], ['S', 0, 11], ['D', 25, 11]].map(([k, x, y]) => `<rect x="${x - 11}" y="${y - 11}" width="22" height="22" rx="4" fill="#e0b94f"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-family="Montserrat, sans-serif" font-weight="700" font-size="16" fill="#141c30">${k}</text>`).join('')),
        both: svg(arc(46, -30, 30, 12, COL.l) + arc(34, -30, 30, 12, COL.r) + line + mice(0, COL.l) + mice(1, COL.r)),
        cave: svg('<path d="M-30 -30 l14 -8 12 10 -6 14 -16 0z M6 -38 l12 -2 8 12 -10 10 -12 -6z M-6 -2 l10 -8 12 6 -2 14 -14 4z M24 2 l8 -6 8 8 -4 10 -10 0z M-34 8 l8 -4 8 6 -4 10 -10 0z" fill="#8d7a64" stroke="#d9c7ab" stroke-width="2.5"/>' + '<path d="M-38 34 H38" stroke="#ffcf5c" stroke-width="7" stroke-dasharray="9 6"/>'),
        deeper: svg('<path d="M-20 -18 L0 2 L20 -18 M-20 6 L0 26 L20 6" fill="none" stroke="#e0b94f" stroke-width="8"/>'),
    };
})();
