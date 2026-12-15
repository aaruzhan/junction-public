// Small formatting helpers for the panels and exports.

// "5 minutes ago", "yesterday", … in the visitor's language.
export function relativeTime(ms, lang, now = Date.now()) {
  const s = Math.max(0, (now - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  if (s < 60) return rtf.format(-Math.round(s), 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}

const csvCell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
const csvRow = cells => cells.map(csvCell).join(',');

// Admin export: every mark, then every participant profile. Starts with a BOM so Excel reads UTF-8.
export function toCsv({ strokes, hidden, reportCounts, people }) {
  const rows = [
    ['key', 'author', 'face', 'color', 'width_cm', 'brush', 'points', 'created', 'hidden', 'reports'].join(
      ',',
    ),
  ];
  for (const s of strokes) {
    rows.push(
      csvRow([
        s.key,
        s.author,
        s.f,
        s.c,
        s.w,
        s.b,
        s.p.length / 2,
        new Date(s.t).toISOString(),
        hidden.has(s.key),
        reportCounts.get(s.key) || 0,
      ]),
    );
  }
  rows.push('', ['participant', 'city', 'quote', 'lang', 'joined'].join(','));
  for (const p of people) {
    rows.push(csvRow([p.id, p.city, p.quote, p.lang, p.t ? new Date(p.t).toISOString() : '']));
  }
  return '﻿' + rows.join('\n');
}
