export interface FurnitureModel {
  id: string
  title: string
  description: string
  src: string
  preview: string
  base: { width: number; height: number; depth: number }
  category: string
}

export const FURNITURE_MODELS: FurnitureModel[] = [
  {
    id: 'wardrobe-modern', title: 'Шкаф с секциями хранения',
    description: 'Корпусная система с полками, выдвижными ящиками и штангой для одежды.',
    src: '/models/wardrobe-modern.glb', preview: '/works/wardrobe-modern.webp',
    base: { width: 180, height: 235, depth: 62 }, category: 'wardrobes'
  },
  {
    id: 'kitchen-island', title: 'Кухонный остров и пеналы',
    description: 'Модульная композиция с рабочей поверхностью и высокими секциями.',
    src: '/models/kitchen-island.glb', preview: '/works/kitchen-island.webp',
    base: { width: 210, height: 205, depth: 100 }, category: 'kitchens'
  },
  {
    id: 'tv-wall-modern', title: 'ТВ-зона и подвесная тумба',
    description: 'Стеновая панель, открытые полки и вместительная тумба.',
    src: '/models/tv-wall-modern.glb', preview: '/works/tv-wall-modern.webp',
    base: { width: 225, height: 250, depth: 48 }, category: 'living-rooms'
  }
]

export const FINISHES = [
  { name: 'Натуральный дуб', value: '#ae855b' },
  { name: 'Матовый айвори', value: '#e2ded3' },
  { name: 'Графит', value: '#36393d' },
  { name: 'Орех', value: '#76523b' },
  { name: 'Светлый серый', value: '#a9adb0' }
]
