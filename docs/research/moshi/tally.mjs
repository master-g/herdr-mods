#!/usr/bin/env node
// Parse raw/reviews/*.json (RSS + web API), dedupe by review id, write reviews.csv,
// print stats, and render mentions.md from the hand-built feature-mentions.json.
// Usage: node tally.mjs   (no deps; rerun after fetch-reviews.sh or after editing the mentions file)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const rawDir = join(here, 'raw/reviews');
const byId = new Map();

for (const f of readdirSync(rawDir).filter(f => f.endsWith('.json')).sort()) {
  const [src, country] = f.split('-');
  const j = JSON.parse(readFileSync(join(rawDir, f), 'utf8'));
  const rows = src === 'rss'
    ? [].concat(j.feed.entry ?? []).filter(e => e['im:rating']).map(e => ({
        id: e.id.label, country, rating: +e['im:rating'].label, version: e['im:version']?.label ?? '',
        date: e.updated.label.slice(0, 10), title: e.title.label, content: e.content.label }))
    : j.data.map(d => ({
        id: d.id, country, rating: d.attributes.rating, version: '',
        date: d.attributes.date.slice(0, 10), title: d.attributes.title, content: d.attributes.review }));
  for (const r of rows) {
    const prev = byId.get(r.id);
    // same id can come from both sources; keep the first, fill version from RSS
    byId.set(r.id, prev ? { ...prev, version: prev.version || r.version } : r);
  }
}

const reviews = [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
const csvCell = v => /[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
const cols = ['id', 'country', 'rating', 'version', 'date', 'title', 'content'];
writeFileSync(join(here, 'reviews.csv'),
  [cols.join(','), ...reviews.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\n') + '\n');

const avg = xs => xs.length ? (xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(2) : '-';
const perCountry = {};
for (const r of reviews) perCountry[r.country] = (perCountry[r.country] ?? 0) + 1;
const stars = [5, 4, 3, 2, 1].map(s => `${s}★ ${reviews.filter(r => r.rating === s).length}`).join(', ');
console.log(`reviews: ${reviews.length} (avg ${avg(reviews.map(r => r.rating))}); ${stars}`);
console.log('per country:', JSON.stringify(perCountry));
console.log(`dates: ${reviews.at(-1)?.date} .. ${reviews[0]?.date}`);

const mfile = join(here, 'feature-mentions.json');
if (!existsSync(mfile)) process.exit(0);
const themes = JSON.parse(readFileSync(mfile, 'utf8'));

const missing = [];
const tagged = new Set();
for (const t of Object.values(themes)) for (const id of [...t.praise, ...t.request]) {
  if (!byId.has(id)) missing.push(id); else tagged.add(id);
}
if (missing.length) { console.error('ids in feature-mentions.json not in reviews:', missing.join(' ')); process.exit(1); }
console.log(`tagged reviews: ${tagged.size}, untagged: ${reviews.length - tagged.size}`);

const quote = id => {
  const r = byId.get(id);
  const text = `${r.title} — ${r.content}`.replace(/\s+/g, ' ');
  return `> ${text.length > 320 ? text.slice(0, 317) + '…' : text} (id ${id}, ${r.rating}★, ${r.country})`;
};
const rows = Object.entries(themes)
  .map(([key, t]) => ({ key, ...t, ids: [...new Set([...t.praise, ...t.request])] }))
  .sort((a, b) => b.ids.length - a.ids.length);

const out = [
  '# Moshi App Store 评论：功能主题统计',
  '',
  `由 \`tally.mjs\` 根据 \`feature-mentions.json\` 生成，勿手改。样本：${reviews.length} 条有文字的评论（去重后），` +
    `平均 ${avg(reviews.map(r => r.rating))} 星，日期 ${reviews.at(-1)?.date} 至 ${reviews[0]?.date}。` +
    '一条评论可属于多个主题；同一条在同一主题里可以既是称赞又是请求。均分按提到该主题的所有评论算。' +
    '来源以 apps.apple.com 网页 API 为主（各店面全部文字评论），RSS 当天只在 cn/es 有返回；只打分不写字的评分不在样本里（美国区 653 个评分里只有 87 条有文字；日本区 242 个评分、19 条文字），主题计数都是小数字，只看相对多少。' +
    '主题归类由人读评论后手工标注，写在 feature-mentions.json。',
  '',
  '| 主题 | 称赞 | 请求/抱怨 | 提及评论数 | 均分 |',
  '|---|---|---|---|---|',
  ...rows.map(t => `| ${t.label} | ${t.praise.length} | ${t.request.length} | ${t.ids.length} | ${avg(t.ids.map(id => byId.get(id).rating))} |`),
  '',
];
for (const t of rows) {
  out.push(`## ${t.label}`, '', `称赞 ${t.praise.length}，请求/抱怨 ${t.request.length}。${t.note ?? ''}`, '');
  const ex = [...new Set([...t.praise.slice(0, 1), ...t.request.slice(0, 1)])];
  for (const id of [...t.praise, ...t.request]) if (ex.length < 2 && !ex.includes(id)) ex.push(id);
  out.push(...ex.flatMap(id => [quote(id), '']));
}
writeFileSync(join(here, 'mentions.md'), out.join('\n'));
console.log('wrote mentions.md');
