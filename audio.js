'use strict';

MG.Audio = class {
    constructor() {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const c = this.ctx = new Ctx({ latencyHint: 'interactive', sampleRate: 48000 });
        this.master = c.createDynamicsCompressor();
        this.master.threshold.value = -9; this.master.ratio.value = 6; this.master.attack.value = 0.004; this.master.release.value = 0.12;
        const room = this.room = c.createGain(), last = c.createWaveShaper(), curve = new Float32Array(4097);
        room.gain.value = 0.82;
        for (let i = 0; i < curve.length; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); }
        last.curve = curve;
        const half = c.createGain();
        half.gain.value = 0.5;   // the curve covers -2 to 2
        this.master.connect(room); room.connect(half); half.connect(last); last.connect(c.destination);
        this.out = last;
        const song = c.createGain();
        song.gain.value = 1.68;   // what the compressor used to add
        song.connect(room);
        this.duck = c.createGain();
        this.musicVol = c.createGain();
        this.sfxVol = c.createGain();
        this.duck.connect(this.musicVol); this.musicVol.connect(song);
        this.sfxVol.connect(this.master);
        this.bus = c.createGain();
        this.send = c.createGain();
        this.echo = c.createConvolver();
        this.bus.connect(this.sfxVol); this.send.connect(this.echo); this.echo.connect(this.sfxVol);
        this.picks = {};
        this.skew = null;
        this.wild = 0; this.wildAt = 0;   // readings in a row far from the gap, and the last of them
        this.startAt = 0;
        this.buffers = {};
    }

    load() {
        const c = this.ctx;
        for (const [name, list] of Object.entries(MG.sounds(c.sampleRate))) {
            this.buffers[name] = list.map((x) => { const b = c.createBuffer(1, x.length, c.sampleRate); b.copyToChannel(x, 0); return b; });
        }
        const ir = MG.room(c.sampleRate), b = c.createBuffer(2, ir[0].length, c.sampleRate);
        ir.forEach((x, i) => b.copyToChannel(x, i));
        this.echo.buffer = b;
    }

    volumes(music, sfx) {
        this.musicVol.gain.value = music * music;
        this.sfxVol.gain.value = sfx * sfx;
    }

    wet(name) { return { core: 0.3, both: 0.35, holdEnd: 0.25, layer: 0.4, over: 0.4 }[name] || 0.1; }

    sfx(name, { gain = 1, pan = 0, rate = 1, at = 0, pick = this.picks[name] || 0 } = {}) {
        const list = this.buffers[name] || this.buffers[`${name}.${pick}`], c = this.ctx;
        if (!list) return null;
        const src = c.createBufferSource(), g = c.createGain(), w = c.createGain();
        src.buffer = list[0];
        src.playbackRate.value = rate;
        g.gain.value = gain; w.gain.value = this.wet(name);
        src.connect(g);
        let out = g;
        if (pan && c.createStereoPanner) { out = c.createStereoPanner(); out.pan.value = MG.clamp(pan, -1, 1); g.connect(out); }
        out.connect(this.bus); out.connect(w); w.connect(this.send);
        src.start(at);
        return { src, g };
    }

    holdOn(secs, ticks, { low = false, pick = this.picks.hold || 0 } = {}) {
        this.holdOff();
        const c = this.ctx, now = c.currentTime, end = now + Math.max(0.2, secs), out = c.createGain(), w = c.createGain(), nodes = [], k = low ? 0.82 : 1;
        out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(1, now + 0.03);
        w.gain.value = 0.25;
        out.connect(this.bus); out.connect(w); w.connect(this.send);
        const loop = (name, g0, g1, r0, r1, f0, f1) => {
            const src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
            src.buffer = this.buffers[name][0]; src.loop = true;
            src.playbackRate.setValueAtTime(r0 * k, now); src.playbackRate.linearRampToValueAtTime(r1 * k, end);
            g.gain.setValueAtTime(g0, now); g.gain.linearRampToValueAtTime(g1, end);
            f.type = 'lowpass'; f.frequency.setValueAtTime(f0, now); f.frequency.exponentialRampToValueAtTime(f1, end);
            src.connect(f); f.connect(g); g.connect(out); src.start(now, Math.random()); nodes.push(src);
            return g;
        };
        const rise = (t) => MG.clamp((t - now) / (end - now), 0, 1);
        const tick = (t, level) => {
            const src = c.createBufferSource(), g = c.createGain();
            src.buffer = this.buffers.tick[0]; src.playbackRate.value = (1 + 0.25 * rise(t)) * k; g.gain.value = level * (0.7 + 0.5 * rise(t));
            src.connect(g); g.connect(out); src.start(t); nodes.push(src);
        };
        if (pick === 0) loop('slide', 0.5, 1.5, 0.85, 1.25, 1400, 4200);
        else if (pick === 1) {
            const pulse = loop('hum', 0.8, 1.6, 0.9, 1.3, 300, 1600), g = c.createGain();
            pulse.disconnect(); pulse.connect(g); g.connect(out);
            for (const t of ticks) if (t > now + 0.03) { g.gain.setValueAtTime(1, t); g.gain.setTargetAtTime(1 - 0.75 * rise(t), t + 0.02, 0.03); }
        }
        if (pick !== 1) for (const t of ticks) if (t > now + 0.03) tick(t, pick === 2 ? 1.1 : 0.75);
        this.holding = { out, nodes };
    }
    holdOff() {
        const h = this.holding, now = this.ctx.currentTime;
        if (!h) return;
        this.holding = null;
        h.out.gain.cancelScheduledValues(now); h.out.gain.setTargetAtTime(0, now, 0.018);
        for (const n of h.nodes) n.stop(now + 0.15);
    }

    quakeOn(start, end) {
        this.quakeOff();
        const c = this.ctx, now = c.currentTime, out = c.createGain(), nodes = [];
        out.connect(this.bus);
        for (const [name, at, gain] of [['rise', start - this.buffers.rise[0].duration, 0.8], ['impact', start, 0.9], ['fall', end, 0.6]]) {
            const src = c.createBufferSource(), g = c.createGain();
            src.buffer = this.buffers[name][0]; g.gain.value = gain;
            src.connect(g); g.connect(out); src.start(Math.max(now, at), Math.max(0, now - at)); nodes.push(src);
        }
        this.quaking = { out, nodes };
    }
    quakeOff() {
        const q = this.quaking, now = this.ctx.currentTime;
        if (!q) return;
        this.quaking = null;
        q.out.gain.setTargetAtTime(0, now, 0.08);
        for (const n of q.nodes) n.stop(now + 0.6);
    }

    source(buffer, track) {
        this.stop();
        const c = this.ctx, s = this.song = c.createBufferSource(), g = this.songGain = c.createGain(), now = c.currentTime;
        s.buffer = buffer;
        g.gain.value = MG.clamp(Math.min(0.15 / Math.max(0.01, track.loudness), 0.9 / Math.max(0.1, track.peak)), 0.2, 2.2);
        s.connect(g); g.connect(this.duck);
        this.duck.gain.cancelScheduledValues(now); this.duck.gain.setValueAtTime(1, now);
        return s;
    }
    play(buffer, track, lead) {
        const s = this.source(buffer, track);
        this.startAt = this.ctx.currentTime + lead;
        this.skew = null;   // the gap from the last run is wrong by however long the context stood still since
        s.start(this.startAt, track.start);
    }
    preview(buffer, track, at) { this.source(buffer, track).start(this.ctx.currentTime + 0.02, at); }
    fade(secs) {
        if (!this.song) return;
        const now = this.ctx.currentTime;
        this.songGain.gain.setTargetAtTime(0, now, secs / 5);
        this.song.stop(now + secs);
        this.song = null;
    }

    stop() { this.holdOff(); this.quakeOff(); if (this.song) { try { this.song.stop(); } catch (e) { /* never started */ } this.song.disconnect(); this.song = null; } }

    windDown() {
        if (!this.song) return;
        const now = this.ctx.currentTime, s = this.song;
        s.playbackRate.setValueAtTime(1, now); s.playbackRate.linearRampToValueAtTime(0.05, now + 1.7);
        this.duck.gain.cancelScheduledValues(now); this.duck.gain.setTargetAtTime(0, now + 0.7, 0.4);
        setTimeout(() => { if (this.song === s) this.stop(); }, 2400);
    }

    sync(afresh = false) {
        const c = this.ctx;
        if (c.state !== 'running') return;
        if (afresh) this.skew = null;
        const now = performance.now();
        let raw = c.currentTime - (c.outputLatency || c.baseLatency || 0) - now / 1000;
        const s = c.getOutputTimestamp && c.getOutputTimestamp();
        if (s && s.contextTime > 0 && s.performanceTime > 0 && Math.abs(now - s.performanceTime) < 500) raw = s.contextTime - s.performanceTime / 1000;
        const wild = this.skew != null && Math.abs(raw - this.skew) > 0.06;
        this.wild = wild && Math.abs(raw - this.wildAt) < 0.03 ? this.wild + 1 : wild ? 1 : 0;
        if (wild) this.wildAt = raw;
        if (this.skew == null || this.wild > 20) { this.skew = raw; this.wild = 0; } else if (!wild) this.skew += (raw - this.skew) * 0.02;
    }
    songTime(ms) { return this.skew == null ? -1 : ms / 1000 + this.skew - this.startAt; }

    async pause() { this.held = true; await this.ctx.suspend(); }
    async resume() { await this.ctx.resume(); this.held = false; this.skew = null; this.sync(); }
};
