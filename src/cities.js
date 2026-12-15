// Grouping the free-text "city" answers from visitors for the Stats panel.
// "Алматы", "almaty" and "Almaty " count as one city.

const TRANSLIT = {
  а: 'a',
  ә: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ғ: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  қ: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  ң: 'n',
  о: 'o',
  ө: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ұ: 'u',
  ү: 'u',
  ф: 'f',
  х: 'h',
  һ: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'y',
  і: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};
const ALIAS = {
  alma: 'almaty',
  'alma-ata': 'almaty',
  almaata: 'almaty',
  nursultan: 'astana',
  'nur-sultan': 'astana',
  karagandy: 'karaganda',
  karaganda: 'karaganda',
  chimkent: 'shymkent',
};
export function cityKey(c) {
  const k = c
    .toLowerCase()
    .replace(/[\s.,]+$/g, '')
    .trim()
    .split('')
    .map(ch => TRANSLIT[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9-]/g, '');
  return ALIAS[k] || k;
}

// The most common cities among participants: [{ name, n }], biggest first.
export function topCities(people, limit = 12) {
  const cities = new Map();
  for (const p of people) {
    const c = String(p.city || '')
      .trim()
      .slice(0, 60);
    if (!c) continue;
    const k = cityKey(c);
    const e = cities.get(k) || { name: c.charAt(0).toLocaleUpperCase() + c.slice(1), n: 0 };
    e.n++;
    cities.set(k, e);
  }
  return [...cities.values()].sort((a, b) => b.n - a.n).slice(0, limit);
}
