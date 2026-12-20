import { describe, it, expect, vi } from 'vitest';

// Glow sprites need a real canvas; nothing here draws them for real.
vi.mock('../js/glow.js', () => ({ drawGlow: () => {}, drawBolt: () => {} }));

import {
    WINDUP, RECOIL_TIME, RECOIL_SQUASH, windupFraction, decay, applyRecoil, recoilPose,
} from '../js/enemies/feel.js';
import { EnemySpawner } from '../js/enemies/spawner.js';
import { Game } from '../js/game.js';

describe('windupFraction', () => {
    it('is 0 outside the wind-up window and 1 when the attack is due', () => {
        expect(windupFraction(5, WINDUP)).toBe(0);
        expect(windupFraction(WINDUP, WINDUP)).toBe(0);
        expect(windupFraction(0, WINDUP)).toBe(1);
        expect(windupFraction(-0.2, WINDUP)).toBe(1);
    });

    it('rises monotonically within [0, 1] as the timer runs down', () => {
        let previous = 0;
        for (let timer = WINDUP; timer >= -0.05; timer -= 0.01) {
            const f = windupFraction(timer, WINDUP);
            expect(f).toBeGreaterThanOrEqual(previous);
            expect(f).toBeGreaterThanOrEqual(0);
            expect(f).toBeLessThanOrEqual(1);
            previous = f;
        }
    });

    it('eases in: the pose is less than halfway at the halfway point', () => {
        expect(windupFraction(WINDUP / 2, WINDUP)).toBeLessThan(0.5);
    });

    it('is 0 for a zero or invalid window', () => {
        expect(windupFraction(0, 0)).toBe(0);
        expect(windupFraction(undefined, WINDUP)).toBe(0);
    });
});

describe('decay', () => {
    it('reaches 0 after the duration and never goes negative', () => {
        let v = 1;
        for (let i = 0; i < 30; i++) {
            v = decay(v, 1 / 60, RECOIL_TIME);
            expect(v).toBeGreaterThanOrEqual(0);
        }
        expect(v).toBe(0);
        expect(decay(0.01, 1, RECOIL_TIME)).toBe(0);
        expect(decay(undefined, 1 / 60, RECOIL_TIME)).toBe(0);
    });
});

describe('applyRecoil / recoilPose', () => {
    it('resets to full instead of stacking and normalises the direction', () => {
        const e = { radius: 16 };
        applyRecoil(e, 600, 0);
        applyRecoil(e, 600, 0);
        expect(e.recoil).toBe(1);
        expect(e.recoilX).toBeCloseTo(1);
        expect(e.recoilY).toBeCloseTo(0);
        applyRecoil(e, 0, 0);
        expect(e.recoilX).toBe(1);
    });

    it('pushes along the knock and squashes most at peak, nothing at rest', () => {
        const e = { radius: 20 };
        applyRecoil(e, 3, 4);
        const peak = recoilPose(e);
        expect(peak.dx).toBeCloseTo(20 * 0.25 * 0.6);
        expect(peak.dy).toBeCloseTo(20 * 0.25 * 0.8);
        expect(peak.squash).toBeCloseTo(RECOIL_SQUASH);
        e.recoil = 0;
        expect(recoilPose(e)).toEqual({ dx: 0, dy: 0, squash: 0 });
    });
});

describe('EnemySpawner recoil', () => {
    const noPool = { get: () => null };

    it('springs a recoiling enemy back to rest without moving it', () => {
        const spawner = new EnemySpawner();
        spawner.timer = 100; // no spawns
        const e = { active: true, type: 'asteroid', x: 50, y: 60, radius: 12,
            update() {}, isOffScreen: () => false };
        applyRecoil(e);
        spawner.enemies = [e];
        for (let i = 0; i < 20; i++) spawner.update(1 / 60, 0, 1280, 720, noPool, 360, null, 80);
        expect(e.recoil).toBe(0);
        expect(e.x).toBe(50);
        expect(e.y).toBe(60);
    });

    it('draws a recoiling enemy inside its own balanced transform', () => {
        const spawner = new EnemySpawner();
        const log = [];
        const ctx = {
            save() { log.push('save'); }, restore() { log.push('restore'); },
            translate() { log.push('translate'); }, rotate() {}, scale() { log.push('scale'); },
            fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }),
        };
        const e = { active: true, x: 10, y: 10, radius: 12, draw: () => log.push('draw') };
        applyRecoil(e);
        spawner.enemies = [e];
        spawner.draw(ctx);
        expect(log).toContain('scale');
        expect(log.filter(c => c === 'save').length).toBe(log.filter(c => c === 'restore').length);
        expect(log.indexOf('scale')).toBeLessThan(log.indexOf('draw'));
    });
});

// Constructing a full Game needs a canvas, audio and GSAP, so these call its
// methods on a minimal stand-in that has just what they touch.
function gameStub() {
    return {
        _hitStopFrames: 0,
        _bossHitStopCooldown: 0,
        _killHitStopCooldown: 0,
        particles: { createExplosion() {} },
        audio: { playImpact() {} },
        anim: { screenFlash() {} },
        killEnemy() {},
    };
}

function enemy(type, hp, maxHp = hp) {
    return { type, hp, maxHp, radius: 16, takeDamage(n) { this.hp -= n; return this.hp <= 0; } };
}

describe('Game.damageEnemy recoil', () => {
    it('knocks back a surviving regular enemy along the shot', () => {
        const e = enemy('spider', 3);
        Game.prototype.damageEnemy.call(gameStub(), e, 1, 600, 0);
        expect(e.recoil).toBe(1);
        expect(e.recoilX).toBeCloseTo(1);
    });

    it('defaults the knock to +X', () => {
        const e = enemy('ship', 2);
        Game.prototype.damageEnemy.call(gameStub(), e, 1);
        expect(e.recoilX).toBe(1);
        expect(e.recoilY).toBe(0);
    });

    it('does not knock back a boss or an enemy the hit kills', () => {
        const boss = enemy('boss', 100);
        Game.prototype.damageEnemy.call(gameStub(), boss, 1, 600, 0);
        expect(boss.recoil).toBeUndefined();
        const dead = enemy('ship', 1);
        Game.prototype.damageEnemy.call(gameStub(), dead, 1, 600, 0);
        expect(dead.recoil).toBeUndefined();
    });
});

describe('Game.killHitStop', () => {
    it('freezes 1-2 frames for a sturdy kill, rate-limited', () => {
        const game = gameStub();
        Game.prototype.killHitStop.call(game, enemy('bomber', 0, 4));
        expect(game._hitStopFrames).toBeGreaterThanOrEqual(1);
        expect(game._hitStopFrames).toBeLessThanOrEqual(2);
        game._hitStopFrames = 0;
        Game.prototype.killHitStop.call(game, enemy('bomber', 0, 4));
        expect(game._hitStopFrames).toBe(0);
    });

    it('skips small enemies and bosses', () => {
        const game = gameStub();
        Game.prototype.killHitStop.call(game, enemy('drone', 0, 1));
        Game.prototype.killHitStop.call(game, enemy('ship', 0, 2));
        Game.prototype.killHitStop.call(game, enemy('boss', 0, 200));
        expect(game._hitStopFrames).toBe(0);
    });

    it('never shortens a longer hit-stop already running', () => {
        const game = gameStub();
        game._hitStopFrames = 8;
        Game.prototype.killHitStop.call(game, enemy('devil', 0, 4));
        expect(game._hitStopFrames).toBe(8);
    });
});
