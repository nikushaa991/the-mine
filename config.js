'use strict';

const MG = globalThis.MG = {};

MG.CFG = {
    health: 100,
    damage: { miss: 8, wrong: 8, early: 8, empty: 4, half: 8, holdBreak: 6, drain: 3 },
    drainEvery: 0.5,                                        // between damage ticks outside the safe circle
    shield: { window: 2.5, threshold: 20, duration: 1.5 },  // this much damage inside the window starts it
    heal: { every: 10, amount: 3, fadeFrom: 6, fadeOver: 8 },  // a streak gives a little health back, less with depth and then none

    grace: 0.025,          // hit window past each visible edge of a spot
    earlyZone: 0.12,       // a press this far before a spot spends it, instead of an empty swing and then a miss
    forgiveHit: 0.10,      // a second press this soon after a hit is a bouncing mouse button
    forgiveMiss: 0.16,     // a press this soon after a miss was meant for the spot already paid for
    releaseEarly: 0.12,    // a hold may be let go this long before its end
    bothSlack: 0.10,       // the second button of a two-button spot may come this long after the first

    points: { hit: 100, core: 250, turn: 150, both: 200, bothCore: 400, holdEnd: 200, holdTick: 10, escape: 1000 },
    holdTickEvery: 0.15,
    streakStep: 10,        // hits per +0.1 multiplier
    streakBonusMax: 1.0,

    rate: 240,             // steps a second the rules are played in, whatever the frame rate
    lateMost: 0.15,        // a press reaches the rules at most this long after its moment

    startLayer: 5,         // where a run starts; the tutorial starts from the top, a rule per layer
    tutorialScore: 0.5,    // on every point of a tutorial, except in a player's very first run
    easyScore: 0.5,        // on every point in easy mode; an easy tutorial is not cut twice
    finishScore: 1.2,      // on the whole score, for being alive when the song ends

    layerSeconds: [18, 22, 24],   // the last one repeats
    rest: 2.8,             // no spots at the start of a layer with a new rule to read; other layers run straight on
    firstNote: 3.2,        // no spots before this at the start of a run
    lesson: { lead: 0.8, every: 2.1, after: 1.6, drift: 95, ways: [0, 180, 270, 90] },

    cave: { secs: 7, share: 0.8, apart: 22, nps: [2.9, 0.1, 1.1], speed: 1.1, minGap: 0.19, swap: 0.17, slack: 0.035, before: 0.45, after: 0.4, warn: 2.4, score: 2, damage: 0.35, drift: 0.4 },

    minRead: 0.62,         // every spot is on screen at least this long before its moment
    maxLead: 2.7,          // and at most this long
    leadAngle: 285,        // never further ahead of the hand than this

    size: 1.18,            // of the circle
    safeRadius: 172,       // how far the circle may drift before it costs health; with `size` it still fits a screen
    playerSpeed: 380,      // WASD
    driftSpeed: [68, 19, 192],  // at the layer that adds it, more per layer, cap: always well under playerSpeed
};

MG.RULES = ['base', 'core', 'rmb', 'both', 'turn', 'hold', 'steer', 'cave'];
MG.HARD_ONLY = ['steer', 'cave'];

MG.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
MG.lerp = (a, b, k) => a + (b - a) * k;

MG.rng = (seed) => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

const NPS = [0.95, 1.10, 1.25, 1.42, 1.65, 1.80, 2.10, 2.35, 2.60, 2.80, 3.00, 3.20, 3.40, 3.55, 3.70];
const MULT = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10];

MG.layerSpec = (i, plan) => {
    const at = (r) => (plan.at[r] <= i ? i - plan.at[r] : -1);
    const C = MG.CFG, D = C.driftSpeed;
    const deep = Math.max(0, i - 3);
    return {
        index: i,
        rule: plan.fresh[i] || null,
        nps: NPS[Math.min(i, NPS.length - 1)],
        speed: Math.min(205, 88 + 8 * i),
        window: Math.max(0.075, 0.125 - 0.0045 * i),
        core: Math.max(0.032, 0.045 - 0.0012 * i),
        minGap: Math.max(0.19, 0.50 - 0.033 * i),
        mult: MULT[Math.min(i, MULT.length - 1)],
        pCore: at('core') >= 0 ? Math.min(0.75, 0.5 + 0.03 * at('core')) : 0,
        pRmb: at('rmb') >= 0 ? Math.min(0.45, 0.32 + 0.02 * at('rmb')) : 0,
        pTurn: at('turn') >= 0 ? Math.min(0.6, 0.35 + 0.03 * at('turn')) : 0,
        pBoth: at('both') >= 0 ? Math.min(0.32, 0.2 + 0.02 * at('both')) : 0,
        pSame: 0.3,    // chance that a spot keeps the button of the one before
        cave: at('cave') >= 0,
        turnEvery: Math.max(1.7, 3.4 - 0.2 * deep),
        pHold: at('hold') >= 0 ? 0.28 : 0,
        holdEvery: Math.max(2.6, 4.2 - 0.2 * deep),
        drift: at('steer') >= 0 ? Math.min(D[2], D[0] + D[1] * at('steer')) : 0,
    };
};

MG.plan = (start = 0, known = [], easy = false) => {
    const at = {}, fresh = {};
    let next = start;
    MG.RULES.filter((r) => !easy || !MG.HARD_ONLY.includes(r)).forEach((r, i) => {
        if (start && (r === 'base' || known.includes(r))) at[r] = Math.min(i, start);
        else { at[r] = start ? ++next : i; fresh[at[r]] = r; }
    });
    return { at, fresh };
};
