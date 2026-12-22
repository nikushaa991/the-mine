'use strict';

(() => {
    const $ = (id) => document.getElementById(id);
    const T = MG.T, host = MG.host;
    const saved = (() => { try { return JSON.parse(localStorage.getItem('mining') || '{}'); } catch (e) { return {}; } })();
    const set = { lang: 'ka', music: 0.75, sfx: 0.85, song: '', easy: null, heard: false, best: {}, hits: { ...MG.SOUND_PICKS }, played: Object.keys(saved.best || {}).length > 0, known: [] };
    for (const k of Object.keys(set)) if (saved[k] != null) set[k] = saved[k];
    if (set.played && !saved.known) set.known = ['base', 'core', 'rmb', 'turn', 'hold'];
    if (host) set.lang = 'ka';
    const save = () => { try { localStorage.setItem('mining', JSON.stringify(set)); } catch (e) { /* storage off */ } };

    const renderer = new MG.Renderer($('stage'), $('wall'));
    const songs = MG.TRACKS.map((t) => ({ id: 'file:' + t.file.replace('.ogg', '.mp3'), key: t.id, name: t.name, secs: t.secs, opts: t.opts, track: MG.BEATS[t.id], bytes: () => trackBytes(t.file) }));
    const trackBytes = async (file) => {
        const inside = $('track:' + file);
        if (inside) return MG.unpack(inside.textContent);
        const r = await fetch('tracks/' + encodeURIComponent(file));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
    };
    let audio = null, game = null, state = 'menu', song = null, raf = 0, lastFrame = 0, shown = {}, bannerTimer = 0, prog = {}, run = {};
    const held = new Set();


    const texts = () => {
        MG.lang = set.lang;
        document.documentElement.lang = set.lang;
        for (const e of document.querySelectorAll('[data-t]')) e.textContent = T(e.dataset.t);
        $('lang').textContent = set.lang === 'ka' ? 'English' : 'ქართული';
        $('tip').textContent = T('finishTip', MG.CFG.finishScore);
        $('easyText').textContent = T('easyText', MG.CFG.easyScore);
        listSongs(); showLearn();
    };
    const easy = () => (set.easy == null ? !set.played : set.easy);
    const showMode = () => { $('easy').setAttribute('aria-checked', String(easy())); $('hard').setAttribute('aria-checked', String(!easy())); };
    const showLearn = () => {
        $('learn').textContent = T('tutorial') + (set.played ? ` ×${MG.CFG.tutorialScore}` : '');
        showMode();
        if (state === 'menu') say(set.played ? '' : T('firstRun'), true);
    };
    const say = (s, calm = false) => { $('note').textContent = s; $('note').classList.toggle('calm', calm); };
    const clock = (secs) => `${Math.floor(Math.round(secs) / 60)}:${String(Math.round(secs) % 60).padStart(2, '0')}`;

    const current = () => songs.find((s) => s.id === set.song) || songs[0];
    const listSongs = () => $('songs').replaceChildren(...songs.map((s) => {
        const b = document.createElement('button'), n = document.createElement('span'), i = document.createElement('span');
        b.className = 'song'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(s === current()));
        n.textContent = s.name; i.textContent = (s.own ? T('yours') + ' ' : '') + (s.secs ? clock(s.secs) : '');
        b.append(n, i);
        b.onclick = () => { choose(s); load(s).then(() => { if (asking) preview(); }, () => {}); };
        return b;
    }));
    const choose = (s) => {
        set.song = s.id; save(); listSongs();
        if (audio) audio.fade(0.3);
        for (const o of songs) if (o !== s) o.buffer = o.job = null;
    };
    const load = (s) => {
        s.job = s.job || (async () => {
            const buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await s.bytes());
            s.track = s.track || await MG.analyze(buffer, s.opts);
            s.secs = s.track.end - s.track.start;
            if (s === current()) s.buffer = buffer; else s.job = null;
        })().catch((e) => { s.job = null; throw e; });
        return s.job;
    };

    const wake = async () => {
        if (!audio) { audio = new MG.Audio(); audio.volumes(set.music, set.sfx); audio.load(); audio.picks = set.hits; }
        if (audio.ctx.state !== 'running') await audio.ctx.resume();
        return audio;
    };

    const addFile = async (file) => {
        if (!file || state !== 'menu') return;
        const s = { id: 'own:' + file.name, name: file.name.replace(/\.[^.]+$/, ''), own: true, bytes: () => file.arrayBuffer() };
        const i = songs.findIndex((o) => o.id === s.id), was = set.song;
        if (i >= 0) songs[i] = s; else songs.push(s);
        choose(s); say(T('listening'), true); $('start').disabled = $('learn').disabled = true;
        try { await load(s); say(''); } catch (e) {
            console.warn(e); say(T(e.message === 'short' ? 'shortSong' : 'badSong'));
            songs.splice(songs.indexOf(s), 1); set.song = was; save();
        }
        $('start').disabled = $('learn').disabled = false; listSongs();
    };


    let previewEnd = 0, dragging = false, asking = false;
    const loudest = (k) => {
        let best = 0, top = -1;
        for (let b = 0; b + 8 <= k.bars; b++) { let e = 0; for (let i = 0; i < 8; i++) e += k.energy[b + i]; if (e > top) { top = e; best = b; } }
        return k.beats[best * 4];
    };
    const preview = async () => {
        const a = await wake(), s = current();
        try { await load(s); } catch (e) { return; }
        if (state !== 'menu' || s !== current()) return;
        if (!a.song) a.preview(s.buffer, s.track, loudest(s.track));
        previewStop();
    };
    const previewStop = () => { clearTimeout(previewEnd); if (!dragging && !asking) previewEnd = setTimeout(() => { if (state === 'menu' && audio) audio.fade(0.6); }, 2000); };

    const ask = (text) => { asking = !!text; $('heard').classList.toggle('hidden', !text); if (text) $('heardText').textContent = T(text); };
    const hearing = () => { showLearn(); ask('heard'); preview(); };
    const heard = (yes) => {
        if (!yes) { say(T('mixer')); ask('heardNow'); return preview(); }
        set.heard = true; save(); showLearn(); ask(null); previewStop();
    };


    const start = async (tutorial, mode = easy()) => {
        if (state === 'loading') return;
        const visit = visits;
        state = 'loading'; ask(null); for (const id of ['start', 'learn', 'again']) $(id).disabled = true; say(T('loading'), true);
        try {
            const a = await wake();
            do { song = current(); await load(song); } while (song !== current());
            const deal = host && await host.ask('start', { song: song.key, tutorial, easy: mode });
            if (visit !== visits) return;
            if (host && !deal) throw new Error('server');
            if (deal) { set.played = deal.played; set.known = deal.known; }
            begin(a, tutorial, mode, deal ? deal.seed : (Math.random() * 2 ** 32) >>> 0);
        } catch (e) { console.warn(e); if (visit === visits) { state = 'menu'; screen('menu'); say(T({ short: 'shortSong', server: 'noServer' }[e.message] || 'badSong')); } } finally { for (const id of ['start', 'learn', 'again']) $(id).disabled = false; }
    };

    const begin = (a, wanted, mode, seed) => {
        run = MG.terms(set, wanted, mode);
        game = MG.run(song.track, seed, run, event);
        shown = {}; held.clear(); renderer.clear(); renderer.setLayer(run.from);
        clearTimeout(previewEnd); a.play(song.buffer, song.track, 1.2); a.sync();
        $('songName').textContent = run.easy ? `${song.name}, ${T('easy')}` : song.name;
        screen(null); $('hud').classList.remove('hidden'); $('count').classList.add('hidden');
        state = 'play'; lastFrame = performance.now();
        cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    };

    const screen = (id) => { for (const s of ['menu', 'pause', 'result', 'lab']) $(s).classList.toggle('hidden', s !== id); if (id) $('stage').style.cursor = ''; else $('stage').style.cursor = 'none'; };

    const frame = () => {
        if (state !== 'play' && state !== 'over') return;
        raf = requestAnimationFrame(frame);
        const now = performance.now(), real = (now - lastFrame) / 1000, dt = Math.min(0.05, real);
        lastFrame = now;
        if (state === 'over') { renderer.draw(game.t, game, dt); return; }
        audio.sync();
        if (audio.songTime(now) > game.t + real + 0.3) audio.sync(true);
        const t = Math.max(game.t, audio.songTime(now));
        game.update(t);
        renderer.draw(audio.songTime(now), game, dt);
        hud();
    };

    const put = (key, value, fn) => { if (shown[key] !== value) { shown[key] = value; fn(value); } };
    const hud = () => {
        put('score', Math.round(game.score), (v) => { $('score').textContent = v.toLocaleString('en-US'); });
        put('mult', game.mult.toFixed(1), (v) => { $('mult').textContent = `×${v}`; });
        put('hp', Math.ceil(game.hp), (v) => { $('hpNum').textContent = v; const s = `scaleX(${v / MG.CFG.health})`; $('hpFill').style.transform = s; $('hpLost').style.transform = s; });
        put('shield', game.shielded(), (v) => $('hp').classList.toggle('shield', v));
        const L = game.chart.layers, l = L[Math.max(0, game.layer)], next = L[game.layer + 1];
        put('layer', l.index, (v) => { $('layerName').textContent = T('layer', v + 1); });
        const want = game.chart.secs(Math.max(0, game.layer));
        put('taught', l.spec.lesson ? game.t >= l.spec.lesson.end : null, (v) => { if (v) banner('steer', 'steerOut', 5000); });
        if (prog.layer !== l) prog = { layer: l, t: l.start, k: 0 };
        const left = next ? next.start - prog.t : Math.min(Math.max(want - (prog.t - l.start), 8.5), game.chart.length - prog.t);
        prog.k += (1 - prog.k) * MG.clamp((game.t - prog.t) / Math.max(left, 0.001), 0, 1); prog.t = game.t;
        put('time', clock(MG.clamp(game.t, 0, game.chart.length)), (v) => { $('songTime').textContent = `${v} / ${clock(game.chart.length)}`; });
        put('prog', Math.round(prog.k * 200) / 200, (v) => { $('layerFill').style.transform = `scaleX(${v})`; });
    };
    const banner = (rule, text = rule + 'Text', ms = rule === 'deeper' ? 2300 : rule === 'steer' ? 12000 : 6500) => {
        $('bannerIcon').innerHTML = MG.ICONS[rule]; $('bannerTitle').textContent = T(rule); $('bannerText').textContent = T(text);
        $('banner').classList.add('on'); clearTimeout(bannerTimer);
        bannerTimer = setTimeout(() => $('banner').classList.remove('on'), ms);
    };
    const red = (k) => { const h = $('hurt'); h.style.transition = 'none'; h.style.opacity = k; h.getBoundingClientRect(); h.style.transition = 'opacity 420ms ease'; h.style.opacity = 0; };

    const holdSound = (n) => {
        const c = game.chart, g = c.track.grid, ticks = [];
        for (let k = 1; k < n.beats * g - 0.01; k++) ticks.push(audio.startAt + c.beatTime(n.beat + k / g));
        audio.holdOn(audio.startAt + n.end - audio.ctx.currentTime, ticks, { low: n.btn === 1 });
    };
    const event = (type, e) => {
        renderer.on(type, e, game);
        const pan = e.note ? Math.sin(e.note.th * Math.PI / 180) * 0.45 : 0;
        if (type === 'part') audio.sfx(e.btn ? 'hitR' : 'hitL', { gain: 0.6, pan });
        else if (type === 'hit' && e.note.both) {
            audio.sfx('both', { gain: 0.95, pan }); audio.sfx(e.note.part.btn ? 'hitL' : 'hitR', { gain: 0.45, pan });
            if (e.core) audio.sfx('core', { gain: 0.5, pan });
        } else if (type === 'hit') {
            const g = 0.82 + Math.min(0.18, game.streak * 0.004);
            if (e.core) audio.sfx('core', { gain: 0.95, pan });
            audio.sfx(e.note.btn ? 'hitR' : 'hitL', { gain: e.core ? 0.55 : g, pan });
            if (e.note.hold) holdSound(e.note);
        } else if (type === 'holdEnd') { audio.holdOff(); audio.sfx('holdEnd', { pan, pick: audio.picks.hold || 0 }); }
        else if (type === 'holdBreak') { audio.holdOff(); audio.sfx('miss', { pan }); }
        else if (type === 'turn') audio.sfx('turn', { gain: 0.75 });
        else if (type === 'miss') audio.sfx('miss', { pan });
        else if (type === 'empty') audio.sfx('empty');
        else if (type === 'hurt') {
            if (e.why === 'drain') { red(0.55); audio.sfx('miss', { gain: 0.6 }); } else red(0.85);
        } else if (type === 'shield') audio.sfx('shield');
        else if (type === 'shieldEnd') audio.sfx('shieldEnd');
        else if (type === 'heal' || type === 'steered') audio.sfx('heal');
        else if (type === 'caveWarn') { audio.quakeOn(audio.startAt + e.cave.start, audio.startAt + e.cave.end); banner('cave', 'caveNow', 4200); }
        else if (type === 'caveEnd') { if (e.clean) audio.sfx('core', { gain: 0.8 }); }
        else if (type === 'layerSoon') audio.sfx('layer', { gain: 0.85, rate: 1, at: Math.max(0, audio.startAt + e.layer.start - 1.08) });
        else if (type === 'later') audio.sfx('empty');
        else if (type === 'layer') {
            if (e.layer.spec.rule || !e.first) banner(e.layer.spec.rule || 'deeper');
        } else if (type === 'over') end('dead');
        else if (type === 'won') end('won');
    };

    const learned = () => {
        MG.learn(set, game);
        run.next = run.first && set.played ? T('learnDone', MG.CFG.startLayer) : '';
        save();
    };
    const send = () => { if (host) run.saved = host.ask('finish', { steps: game.n, log: game.log }); };
    const end = (how) => {
        if (state === 'over') return;
        state = 'over';
        hud(); audio.holdOff(); audio.quakeOff();
        if (how === 'dead') { audio.sfx('over'); audio.windDown(); } else if (how === 'won') { audio.sfx('layer'); audio.fade(2.5); } else audio.stop();
        $('banner').classList.remove('on');
        learned(); send();
        setTimeout(() => result(how), { dead: 1700, won: 2000, quit: 0 }[how]);
    };
    const keepBest = (score) => { const old = set.best[song.id] || 0; if (score > old) { set.best[song.id] = score; save(); } return old; };
    const result = (how) => {
        if (state !== 'over') return;
        const r = game.result(), old = keepBest(r.score), mine = run;
        $('resTitle').textContent = T({ dead: 'done', won: 'won', quit: 'stopped' }[how]);
        $('resScore').textContent = r.score.toLocaleString('en-US');
        $('resBest').textContent = r.score > old ? T('record') : old ? T('bestScore', old.toLocaleString('en-US')) : '';
        const ms = Math.round(Math.abs(r.offset) * 1000);
        const rows = [['reached', r.layer], ['accuracy', `${Math.round(r.accuracy * 100)}%`], ['cores', r.cores], ['bestStreak', r.best], ['timing', ms < 6 ? T('onTime') : T(r.offset < 0 ? 'msEarly' : 'msLate', ms)]];
        if (game.factor !== 1) rows.push([run.easy ? 'easy' : 'tutorial', `×${game.factor}`]);
        if (how === 'won') rows.push(['finished', `×${MG.CFG.finishScore}`]);
        $('resList').replaceChildren(...rows.flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = T(k); b.textContent = v; return [a, b]; }));
        $('resNext').textContent = run.next;
        $('resRank').textContent = '';
        if (run.saved) run.saved.then((kept) => {
            if (run !== mine) return;
            $('resRank').textContent = kept ? kept.rank ? T('rank', kept.rank, kept.total) : '' : T('notSaved');
            if (kept) set.best[song.id] = kept.best;
        });
        $('hud').classList.add('hidden'); cancelAnimationFrame(raf); renderer.wipe();
        state = 'result'; screen('result'); $('again').focus();
    };
    const toMenu = () => { if (audio) audio.stop(); cancelAnimationFrame(raf); renderer.wipe(); $('hud').classList.add('hidden'); state = 'menu'; screen('menu'); showLearn(); };

    const pause = async () => {
        if (state !== 'play') return;
        state = 'paused'; steer(); game.input(4);
        screen('pause'); $('go').focus();
        await audio.pause();
    };
    const unpause = async () => {
        if (state !== 'paused') return;
        state = 'counting'; screen(null); $('count').classList.remove('hidden');
        for (let i = 3; i && state === 'counting'; i--) { $('countNum').textContent = i; await new Promise((r) => setTimeout(r, 450)); }
        $('count').classList.add('hidden');
        if (state !== 'counting') return;
        await audio.resume();
        state = 'play'; steer(); lastFrame = performance.now(); raf = requestAnimationFrame(frame);
    };

    const quit = async () => { await audio.ctx.resume(); state = 'play'; end('quit'); };
    const restart = async () => {
        if (state !== 'paused') return;
        const visit = visits, { tutorial, easy: mode } = run;
        state = 'over';
        audio.stop(); renderer.wipe(); $('hud').classList.add('hidden'); $('banner').classList.remove('on');
        learned(); keepBest(game.result().score); send();
        await run.saved;   // the server has one run per player: the old one has to be in before the new one starts
        if (visit === visits) start(tutorial, mode);
    };


    const when = (e) => { const now = performance.now(), at = e.timeStamp && Math.abs(now - e.timeStamp) < 100 ? e.timeStamp : now; return audio.songTime(at); };
    window.addEventListener('mousedown', (e) => {
        if (state !== 'play' || (e.button !== 0 && e.button !== 2)) return;
        e.preventDefault();
        game.input(e.button === 2 ? 1 : 0, when(e));
    });
    window.addEventListener('mouseup', (e) => { if (state === 'play') game.input(e.button === 2 ? 3 : 2, when(e)); });
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    const DIR = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
    const steer = () => { if (!game) return; let x = 0, y = 0; if (state === 'play') for (const k of held) { x += DIR[k][0]; y += DIR[k][1]; } x = MG.clamp(x, -1, 1); y = MG.clamp(y, -1, 1); if (x !== game.keys.x || y !== game.keys.y) game.input(MG.steer(x, y)); };
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape') { if (state === 'play') pause(); else if (state === 'paused') unpause(); else if (state === 'lab') labClose(); else if (host && (state === 'menu' || state === 'result')) leave(); return; }
        if (DIR[e.code] && (state === 'play' || state === 'counting')) { e.preventDefault(); held.add(e.code); steer(); }
    });
    window.addEventListener('keyup', (e) => { if (DIR[e.code]) { held.delete(e.code); steer(); } });
    window.addEventListener('blur', () => { held.clear(); pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });


    let labTimer = 0;
    const labBeat = () => {
        const now = audio.ctx.currentTime;
        if (!audio.song || !song || !song.track) return { at: now + 0.02, len: 0.5, grid: 4 };
        const k = song.track, u = now + 0.05 - audio.startAt + k.start, i = MG.clamp(k.beats.findIndex((b) => b >= u), 1, k.beats.length - 1), len = k.beats[i] - k.beats[i - 1];
        return { at: audio.startAt + k.beats[i] - k.start, len, grid: k.grid };
    };
    const labPlay = async (key) => {
        const a = await wake(), b = labBeat();
        clearTimeout(labTimer); a.holdOff();
        if (key === 'hitL' || key === 'hitR') for (let i = 0; i < 4; i++) a.sfx(key, { at: b.at + i * b.len });
        else if (key === 'core' || key === 'both') for (let i = 0; i < 2; i++) { const at = b.at + i * 2 * b.len; a.sfx(key, { at, gain: 0.95 }); a.sfx('hitL', { at, gain: 0.55 }); if (key === 'both') a.sfx('hitR', { at, gain: 0.45 }); }
        else if (key === 'hold') {
            const secs = 3 * b.len, ticks = Array.from({ length: 3 * b.grid - 1 }, (_, i) => b.at + (i + 1) * b.len / b.grid);
            labTimer = setTimeout(() => {
                a.sfx('hitL'); a.holdOn(b.at + secs - a.ctx.currentTime, ticks);
                labTimer = setTimeout(() => { a.holdOff(); a.sfx('holdEnd', { pick: a.picks.hold || 0 }); }, (b.at + secs - a.ctx.currentTime) * 1000);
            }, Math.max(0, (b.at - a.ctx.currentTime) * 1000));
        } else a.sfx(key, { at: b.at });
    };
    const labRows = () => $('labRows').replaceChildren(...Object.keys(MG.SOUND_PICKS).map((key) => {
        const row = document.createElement('div'), name = document.createElement('span');
        row.className = 'labRow'; name.textContent = T('s_' + key); row.append(name);
        T('n_' + key).forEach((label, i) => {
            const b = document.createElement('button');
            b.textContent = label; b.setAttribute('aria-pressed', String((set.hits[key] || 0) === i));
            b.onclick = () => {
                set.hits[key] = i; save();
                row.querySelectorAll('button').forEach((x, j) => x.setAttribute('aria-pressed', String(i === j)));
                labPlay(key);
            };
            row.append(b);
        });
        return row;
    }));
    const labOpen = async () => { ask(null); await wake(); clearTimeout(previewEnd); audio.stop(); labRows(); $('labMusic').checked = false; state = 'lab'; screen('lab'); };
    const labClose = () => { clearTimeout(labTimer); audio.stop(); state = 'menu'; screen('menu'); };
    const labMusic = async (e) => {
        if (!e.target.checked) return audio.stop();
        await load(song = current());
        if (state === 'lab' && $('labMusic').checked) audio.play(song.buffer, song.track, 0.1);
    };


    let visits = 0;
    const leave = () => host.ask('close');
    if (host) {
        host.open = (p) => {
            set.played = p.played; set.known = p.known; set.best = {};
            for (const s of songs) if (p.best[s.key]) set.best[s.id] = p.best[s.key];
            toMenu(); load(current()).catch(() => {});
            if (!set.heard && set.music > 0) hearing();
        };
        host.close = () => {
            visits++;
            if (state === 'play' || state === 'paused' || state === 'counting') { MG.learn(set, game); send(); }
            ask(null); clearTimeout(previewEnd); clearTimeout(labTimer); toMenu();
            if (audio) audio.ctx.suspend();
            for (const s of songs) s.buffer = s.job = null;
        };
        $('leave').onclick = leave;
    }


    $('lang').onclick = () => { set.lang = set.lang === 'ka' ? 'en' : 'ka'; save(); texts(); };
    $('start').onclick = () => start(false); $('learn').onclick = () => start(true);
    $('again').onclick = () => start(run.tutorial && !run.first);
    $('toMenu').onclick = toMenu; $('go').onclick = unpause;
    $('restart').onclick = restart; $('quit').onclick = quit; $('exit').onclick = host ? leave : quit;
    $('easy').onclick = () => { set.easy = true; save(); showMode(); }; $('hard').onclick = () => { set.easy = false; save(); showMode(); };
    $('hear').onclick = hearing; $('heardYes').onclick = () => heard(true); $('heardNo').onclick = () => heard(false);
    $('openLab').onclick = labOpen; $('labClose').onclick = labClose; $('labMusic').onchange = labMusic;
    $('vMusic').value = set.music; $('vSfx').value = set.sfx;
    $('vMusic').oninput = (e) => { set.music = +e.target.value; save(); if (audio) audio.volumes(set.music, set.sfx); preview(); };
    $('vMusic').onpointerdown = () => { dragging = true; preview(); };
    for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { if (dragging) { dragging = false; previewStop(); } });
    $('vSfx').oninput = (e) => { set.sfx = +e.target.value; save(); if (audio) audio.volumes(set.music, set.sfx); };
    $('vSfx').onchange = async () => (await wake()).sfx('hitL');
    $('file').onchange = (e) => { addFile(e.target.files[0]); e.target.value = ''; };
    window.addEventListener('dragover', (e) => { e.preventDefault(); if (state === 'menu') document.body.classList.add('dragging'); });
    window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
    window.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); if (state === 'menu') addFile(e.dataTransfer.files[0]); });
    const fit = () => { document.documentElement.style.setProperty('--ui', MG.clamp(Math.min(window.innerWidth / 1600, window.innerHeight / 1000), 0.55, 2)); renderer.resize(); };
    window.addEventListener('resize', fit);
    fit(); texts();
    if (!host) load(current()).catch(() => {});

    MG.debug = { get game() { return game; }, get audio() { return audio; }, get state() { return state; }, songs, renderer, wake };
})();
