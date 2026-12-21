// 把 README 標記區塊內的數字與文章換成 mattye.dev 的最新資料。
// 只讀公開網站：專案清單是人工決定要公開的，刻意不在自動範圍內。
// RSS 也包含各專案專欄的文章。收 /writing/ 與 /projects/one-more-step/
//（2026-12-10 由 owner 決定納入 One More Step）；其他新欄目要不要露出同樣由人決定。
// 任何資料抓不到或解析不出來就直接失敗，不會把 README 寫壞。
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SITE = 'https://mattye.dev';
// mattye.dev 對 GitHub Actions 的 IP 回 403；同一份內容從 Pages 網址讀。連結仍指向 mattye.dev。
const SOURCE = 'https://personal-website-1m7.pages.dev';
const POSTS = 3;
// 寫作清單收錄的網址前綴：/writing/ 與 One More Step 專欄
const WRITING_PATHS = [`${SITE}/writing/`, `${SITE}/projects/one-more-step/`];
// 公開但不適合放在 GitHub 首頁的文章
const EXCLUDE = new Set([`${SITE}/writing/In-Memory-of-Miguel-Li/`]);

export function parseStats(md) {
  const read = (en, zh) => {
    const m =
      md.match(new RegExp(`${en}\\s+([\\d,]+)`)) ??
      md.match(new RegExp(`\\*{0,2}([\\d,]+)\\*{0,2}\\s*${zh}`));
    if (!m) throw new Error(`speeches.md 找不到 ${en}／${zh}`);
    return m[1];
  };
  return {
    events: read('Total Events', '場次累計'),
    hours: read('Total Hours', '講台時數'),
    audience: read('Audience', '觸及人次'),
  };
}

const unescapeXml = (s) =>
  s
    .replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

export function parsePosts(xml, limit = POSTS) {
  const posts = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const tag = (name) =>
      unescapeXml(item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]?.trim() ?? '');
    return { title: tag('title'), link: tag('link'), date: new Date(tag('pubDate')) };
  });
  const valid = posts
    .filter(
      (p) =>
        p.title &&
        WRITING_PATHS.some((prefix) => p.link.startsWith(prefix)) &&
        !EXCLUDE.has(p.link) &&
        !Number.isNaN(p.date.getTime())
    )
    .sort((a, b) => b.date - a.date)
    .slice(0, limit);
  if (!valid.length) throw new Error('rss.xml 解析不出任何文章');
  return valid;
}

export const statsBlock = ({ events, hours, audience }) =>
  `2020 年至今累積 **${events}** 場演講、工作坊與競賽培訓，**${hours}** 小時講台時數，觸及 **${audience}** 人次；主題涵蓋學術簡報、研究溝通、EMI 教學。`;

export const statsBlockEn = ({ events, hours, audience }) =>
  `Since 2020: **${events}** talks, workshops, and competition coaching sessions, **${hours}** hours on stage, reaching **${audience}** people — on academic presentations, research communication, and EMI teaching.`;

// 英文版文章頁在 /en/ 底下，<title> 是英文標題加站名後綴（· Matt Ye 或 | One More Step）。
export const englishPath = (link) => link.replace(SITE, '/en');

export function parseEnglishTitle(html) {
  const raw = unescapeXml(html.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() ?? '');
  const title = raw.replace(/\s*[·|]\s*(Matt Ye|One More Step|葉淨維 Matt Ye)$/, '').trim();
  if (!title) throw new Error('英文版頁面解析不出標題');
  return title;
}

export const postsBlock = (posts) =>
  posts
    .map((p) => `- [${p.title.replace(/([\[\]])/g, '\\$1')}](${p.link}) · ${p.date.toISOString().slice(0, 10)}`)
    .join('\n');

export function replaceBlock(readme, name, body) {
  const open = `<!-- AUTO:${name} -->`;
  const close = `<!-- /AUTO:${name} -->`;
  const start = readme.indexOf(open);
  const end = readme.indexOf(close);
  if (start < 0 || end < start) throw new Error(`README 找不到 ${name} 區塊標記`);
  return `${readme.slice(0, start + open.length)}\n${body}\n${readme.slice(end)}`;
}

async function get(path) {
  const res = await fetch(`${SOURCE}${path}`, { headers: { 'User-Agent': 'matt-ye-readme-updater' } });
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
  return res.text();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stats = parseStats(await get('/md/speeches.md'));
  const posts = parsePosts(await get('/rss.xml'));
  const postsEn = await Promise.all(
    posts.map(async (p) => ({
      ...p,
      title: parseEnglishTitle(await get(englishPath(p.link))),
      link: `${SITE}${englishPath(p.link)}`,
    }))
  );
  let readme = readFileSync('README.md', 'utf8');
  readme = replaceBlock(readme, 'stats', statsBlock(stats));
  readme = replaceBlock(readme, 'writing', postsBlock(posts));
  readme = replaceBlock(readme, 'stats-en', statsBlockEn(stats));
  readme = replaceBlock(readme, 'writing-en', postsBlock(postsEn));
  writeFileSync('README.md', readme);
}
