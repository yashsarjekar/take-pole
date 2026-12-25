// Driving help. It only changes the inputs before they are recorded, so the server checks the lap exactly as usual.
import { TRACK as T } from './track.js';
import { LINE, speeds } from './line.js';
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// "calm" is the pace if you leave it all to the help; "keen" is the pace once you steer through corners yourself.
export const LEVELS = {
  easy: { name: 'Full', steer: 0.75, calm: speeds(0.33, 0.33), keen: speeds(0.74, 0.66), about: 'Steers and brakes with you. Steer into the corners yourself to go faster' },
  mid: { name: 'Some', steer: 0.35, calm: speeds(0.7, 0.62), keen: speeds(0.84, 0.76), about: 'Light steering help, and brakes if you are far too fast' },
  off: { name: 'None', steer: 0, about: 'Everything is up to you' },
};
// Steering that would follow the racing line from here (-1..1)
export function follow(c) {
  const k = (c.idx + Math.round(Math.max(9, c.vx * 0.34) / T.ds)) % T.N, dx = LINE.x[k] - c.x, dy = LINE.y[k] - c.y;
  return clamp(((c.hx * dy - c.hy * dx) / Math.sqrt(dx * dx + dy * dy)) * (1.5 + c.vx * 0.022) - c.r * 0.05, -1, 1);
}
// One per lap: it keeps track of how much of the steering the player is doing.
export function makeAssist() {
  let trust = 0.5;
  return function assist(c, steer, pedal, level) {
    const L = LEVELS[level];
    if (!L || !L.steer || c.vx < 0) return [steer, pedal];
    const auto = follow(c), edge = clamp((Math.abs(c.lat) / T.hw[c.idx] - 0.55) / 0.5, 0, 1), mine = Math.abs(steer);
    if (Math.abs(auto) > 0.12) trust += ((steer * auto > 0 ? 1 : 0) - trust) / 150;
    // Hands off: the line is followed fully. Steering: your keys lead, with more pull back near the edge.
    const h = clamp(L.steer * (0.75 + 0.5 * edge) * (1 - 0.45 * mine), 0, 1), idle = level === 'easy' ? 1 - Math.min(1, mine * 5) : 0, g = h + (1 - h) * idle;
    const s = clamp(steer * (1 - h * 0.6) + auto * g, -1, 1), k = (c.idx + Math.round((c.vx * 0.06) / T.ds)) % T.N;
    const over = c.vx / Math.sqrt(c.grip) - (L.calm[k] + (L.keen[k] - L.calm[k]) * clamp(trust * 1.5, 0, 1));
    return [s, over > 0 ? Math.min(pedal, clamp(0.4 - over * 0.45, -1, 1)) : pedal];
  };
}
