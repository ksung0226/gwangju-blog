// posts/*.md 를 읽어 docs/ 에 사이트를 만듭니다. 실행: npm run build
import fs from 'node:fs'
import path from 'node:path'
import { marked } from 'marked'

// 11:00~21:00 같은 시간 표기가 취소선으로 바뀌지 않게 합니다.
marked.use({ tokenizer: { del() {} } })

const root = import.meta.dirname
const at = (...p) => path.join(root, ...p)
const read = (...p) => fs.readFileSync(at(...p), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const site = JSON.parse(read('site.json'))
const cats = site.categories
const base = site.url.replace(/\/$/, '')

function load(file) {
  const fail = msg => { throw new Error(`posts/${file}: ${msg}`) }
  const m = read('posts', file).match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) fail('맨 위에 --- 로 감싼 글 정보가 없습니다.')
  const post = { slug: file.slice(0, -3) }
  for (const line of m[1].split('\n').filter(l => l.trim())) {
    const i = line.indexOf(':')
    if (i < 0) fail(`글 정보를 읽을 수 없습니다: ${line}`)
    post[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, '$1')
  }
  for (const k of ['title', 'description', 'date', 'category']) if (!post[k]) fail(`${k} 값이 없습니다.`)
  if (!/^[a-z0-9-]+$/.test(post.slug)) fail('파일 이름은 영어 소문자, 숫자, - 만 쓸 수 있습니다.')
  if (post.slug === 'index' || post.slug === 'about' || post.slug.startsWith('category-')) fail('사이트가 쓰는 이름입니다. 다른 파일 이름을 쓰세요.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date)) fail('date 는 2026-12-29 형식으로 쓰세요.')
  if (!Object.hasOwn(cats, post.category)) fail(`category 는 ${Object.keys(cats).join(', ')} 중 하나여야 합니다.`)
  if (post.cover && !fs.existsSync(at('assets', post.cover))) fail(`assets/${post.cover} 그림이 없습니다.`)
  post.md = m[2]
  return post
}

const posts = fs.readdirSync(at('posts')).filter(f => f.endsWith('.md')).map(load)
  .filter(p => p.draft !== 'true')
  .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug))
const used = Object.keys(cats).filter(c => posts.some(p => p.category === c))

const day = d => { const [y, m, n] = d.split('-').map(Number); return `<time datetime="${d}">${y}년 ${m}월 ${n}일</time>` }
const meta = p => `<p class="meta"><a href="category-${p.category}.html">${esc(cats[p.category])}</a> · ${day(p.date)}</p>`
const img = p => p.cover ? `<img src="assets/${esc(p.cover)}" alt="${esc(p.coverAlt || '')}">` : ''
const list = ps => `<ul class="list">${ps.map(p => `<li>${meta(p)}<h2><a href="${p.slug}.html">${esc(p.title)}</a></h2><p>${esc(p.description)}</p></li>`).join('')}</ul>`

function body(md) {
  const toc = []
  const html = marked.parse(md)
    .replace(/<h2>([\s\S]*?)<\/h2>/g, (_, t) => { toc.push(t); return `<h2 id="s${toc.length}">${t}</h2>` })
    .replace(/<table>/g, '<div class="tbl" tabindex="0"><table>').replace(/<\/table>/g, '</table></div>')
    // 태그 밖의 전화번호를 눌러서 걸 수 있게 합니다.
    .replace(/<[^>]*>|\b0\d{1,3}-\d{3,4}-\d{4}\b/g, x => x[0] === '<' ? x : `<a class="tel" href="tel:${x.replaceAll('-', '')}">${x}</a>`)
  return { html, toc }
}

function page(file, title, description, main, cover) {
  const nav = [['index.html', '전체 글'], ...used.map(c => [`category-${c}.html`, cats[c]]), ['about.html', '소개']]
  const social = cover && base && !cover.endsWith('.svg') ? `<meta property="og:image" content="${esc(`${base}/assets/${cover}`)}">\n` : ''
  const link = base ? `<link rel="canonical" href="${esc(`${base}/${file === 'index.html' ? '' : file}`)}">\n` : ''
  fs.writeFileSync(at('docs', file), `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title === site.name ? title : `${title} | ${site.name}`)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${social}${link}<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gothic+A1:wght@400;600;800&display=swap">
<link rel="stylesheet" href="assets/style.css">
</head><body>
<a class="skip" href="#main">본문으로 가기</a>
<header class="top"><a class="logo" href="index.html">${esc(site.name)}</a><nav aria-label="메뉴">${nav.map(([h, t]) => `<a href="${h}"${h === file ? ' aria-current="page"' : ''}>${esc(t)}</a>`).join('')}</nav></header>
<main id="main">${main}</main>
<footer class="foot"><p>${esc(site.description)}</p></footer>
</body></html>
`)
}

fs.rmSync(at('docs'), { recursive: true, force: true })
fs.mkdirSync(at('docs'))
fs.cpSync(at('assets'), at('docs', 'assets'), { recursive: true })
fs.writeFileSync(at('docs', '.nojekyll'), '')

const [first, ...rest] = posts
page('index.html', site.name, site.description, first
  ? `<article class="lead">${img(first)}<div>${meta(first)}<h2><a href="${first.slug}.html">${esc(first.title)}</a></h2><p>${esc(first.description)}</p></div></article>${rest.length ? `<h2 class="sec">지난 글</h2>${list(rest)}` : ''}`
  : '<p>아직 올린 글이 없습니다.</p>')

for (const c of used) page(`category-${c}.html`, cats[c], `${cats[c]} 글 모음`, `<div class="page"><h1>${esc(cats[c])}</h1>${list(posts.filter(p => p.category === c))}</div>`)

for (const p of posts) {
  const { html, toc } = body(p.md)
  page(`${p.slug}.html`, p.title, p.description, `<article class="post"><header>${meta(p)}<h1>${esc(p.title)}</h1></header>${img(p)}${
    toc.length > 2 ? `<nav class="toc" aria-label="목차"><b>목차</b><ol>${toc.map((t, i) => `<li><a href="#s${i + 1}">${t}</a></li>`).join('')}</ol></nav>` : ''
  }<div class="body">${html}</div><p class="more"><a href="index.html">전체 글 보기</a></p></article>`, p.cover)
}

page('about.html', '소개', site.description, `<article class="post"><header><h1>소개</h1></header><div class="body">${body(read('about.md')).html}</div></article>`)

if (base) {
  const files = ['', 'about.html', ...used.map(c => `category-${c}.html`), ...posts.map(p => `${p.slug}.html`)]
  fs.writeFileSync(at('docs', 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${files.map(f => `<url><loc>${esc(`${base}/${f}`)}</loc></url>`).join('')}</urlset>\n`)
}
console.log(`글 ${posts.length}개로 사이트를 만들었습니다: docs/index.html`)
