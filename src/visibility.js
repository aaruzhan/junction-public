// Which marks a visitor sees. Kept free of DOM and Three.js so it can be unit-tested.
import { AUTO_HIDE } from './config.js';

/**
 * @param {{ key: string, author: string, t: number }} s  a stroke
 * @param {object} v  what the viewer knows:
 *   me ({ id, isAdmin }), hidden, banned, myReports, restored (Sets), reportCounts (Map), delayMs, now
 */
export function isVisible(s, v) {
  if (v.hidden.has(s.key)) return false;
  if (v.banned.has(s.author)) return false;
  const mine = s.author === v.me.id;
  if (!mine && v.myReports.has(s.key)) return false;
  if (!mine && (v.reportCounts.get(s.key) || 0) >= AUTO_HIDE && !v.restored.has(s.key)) return false;
  if (mine || v.me.isAdmin) return true;
  return v.now - s.t >= v.delayMs;
}
