/** Фотографии для обложек направлений. Для остальных направлений показывается условный рисунок. */
const covers: Record<string, string> = {
  kitchens: '/works/work-5.webp',
  wardrobes: '/works/work-2.webp',
  'living-rooms': '/works/work-1.webp',
  hallways: '/works/work-6.webp',
  bedrooms: '/works/work-3.webp'
}

export const coverFor = (slug: string): string | undefined => covers[slug]

export const WORKS = [1, 2, 3, 4, 5, 6].map(n => `/works/work-${n}.webp`)
