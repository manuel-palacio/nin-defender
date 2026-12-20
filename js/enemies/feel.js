// ============================================================
// feel.js — Anticipation and recoil maths for regular enemies
// ============================================================
// Pure helpers behind the "game feel" poses: a wind-up read off each
// enemy's existing attack timer, a short kick after it fires, and the
// knock-back a non-lethal hit gives it. None of this touches gameplay —
// timers, positions and hitboxes stay exactly as they were.

// Seconds before an attack during which the enemy visibly winds up.
export const WINDUP = 0.35;
// Seconds the post-shot kick takes to settle.
export const KICK_TIME = 0.15;
// Seconds a hit enemy takes to spring back to rest.
export const RECOIL_TIME = 0.18;
// Knock-back distance as a fraction of radius, with a floor in pixels so
// the smallest critters still visibly move.
export const RECOIL_DISTANCE = 0.25;
export const RECOIL_MIN_PX = 3;
// Squash at peak recoil: shrinks along the knock, bulges across it.
export const RECOIL_SQUASH = 0.11;

// 0 while `timer` is at or above `windup`, rising to 1 as it reaches 0.
// Eased in so the pose builds slowly and then snaps just before the attack.
export function windupFraction(timer, windup = WINDUP) {
    if (!(windup > 0) || !(timer < windup)) return 0;
    const f = Math.min(1, 1 - Math.max(0, timer) / windup);
    return f * f;
}

// Linear decay of a 0..1 feel value over `duration` seconds; never negative.
export function decay(value, dt, duration) {
    if (!(value > 0)) return 0;
    return Math.max(0, value - dt / duration);
}

// Give an enemy a fresh knock-back along (dirX, dirY). Repeated hits reset
// it to full rather than stacking, so it never exceeds 1.
export function applyRecoil(e, dirX = 1, dirY = 0) {
    const len = Math.hypot(dirX, dirY);
    e.recoil = 1;
    e.recoilX = len > 0 ? dirX / len : 1;
    e.recoilY = len > 0 ? dirY / len : 0;
}

// Draw-time pose for a recoiling enemy: offset along the knock direction
// and a squash amount. Eased out — the spring back slows as it settles.
export function recoilPose(e) {
    const k = Math.min(1, Math.max(0, e.recoil || 0));
    const ease = k * k;
    const dist = Math.max(RECOIL_MIN_PX, (e.radius || 12) * RECOIL_DISTANCE) * ease;
    return {
        dx: (e.recoilX ?? 1) * dist,
        dy: (e.recoilY ?? 0) * dist,
        squash: RECOIL_SQUASH * ease,
    };
}
