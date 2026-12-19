// Создаёт sitemap.xml и robots.txt после сборки.
// Адрес берётся из SITE_URL, иначе из переменных хостинга: URL (Netlify) или CF_PAGES_URL (Cloudflare Pages).
import { copyFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'

const site = (process.env.SITE_URL || process.env.URL || process.env.CF_PAGES_URL || 'http://localhost:4173').replace(/\/$/, '')
const pages = ['/', '/catalog', '/about', '/contacts', '/privacy', '/terms']
const categories = ['kitchens', 'wardrobes', 'dressing-rooms', 'bedrooms', 'kids', 'living-rooms', 'hallways', 'office', 'other']
const all = [...pages, ...categories.map(c => `/catalog/${c}`)]

const loc = (lang, p) => site + (lang === 'ru' ? p : p === '/' ? '/kk' : `/kk${p}`)

const urls = all
  .flatMap(p =>
    ['ru', 'kk'].map(lang => {
      const links = [
        `<xhtml:link rel="alternate" hreflang="ru" href="${loc('ru', p)}"/>`,
        `<xhtml:link rel="alternate" hreflang="kk" href="${loc('kk', p)}"/>`,
        `<xhtml:link rel="alternate" hreflang="x-default" href="${loc('ru', p)}"/>`
      ].join('')
      return `<url><loc>${loc(lang, p)}</loc>${links}</url>`
    })
  )
  .join('\n')

mkdirSync('dist', { recursive: true })
writeFileSync(
  'dist/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`
)
writeFileSync(
  'dist/robots.txt',
  `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /api/\n\nSitemap: ${site}/sitemap.xml\n`
)
console.log(`sitemap.xml и robots.txt созданы для ${site}`)

// Только для GitHub Pages: он отдаёт 404.html на неизвестные адреса, поэтому копируем в него главную страницу.
// На других хостингах файл не нужен и вреден: ответ 404 получили бы все внутренние страницы.
if (process.env.PAGES_TARGET === 'github' && existsSync('dist/index.html')) {
  copyFileSync('dist/index.html', 'dist/404.html')
  console.log('404.html создан для GitHub Pages')
}