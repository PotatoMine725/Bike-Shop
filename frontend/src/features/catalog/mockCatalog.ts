import type { CategoryNode, ProductListItem } from '@/features/catalog/types'

export const mockCategoryTree: CategoryNode[] = [
  {
    id: 1,
    name: 'Xe đạp',
    slug: 'xe-dap',
    children: [
      { id: 11, name: 'Xe đạp Road', slug: 'road', children: [] },
      { id: 12, name: 'Xe đạp MTB', slug: 'mtb', children: [] },
      { id: 13, name: 'Xe đạp Touring', slug: 'touring', children: [] },
      { id: 14, name: 'Xe đạp Hybrid', slug: 'hybrid', children: [] },
    ],
  },
  {
    id: 2,
    name: 'Phụ kiện',
    slug: 'phu-kien',
    children: [
      { id: 21, name: 'Mũ bảo hiểm', slug: 'helmet', children: [] },
      { id: 22, name: 'Đèn xe', slug: 'light', children: [] },
    ],
  },
]

export const mockFeaturedProducts: ProductListItem[] = [
  {
    id: 1,
    slug: 'aerion-r7-carbon',
    name: 'Aerion R7 Carbon',
    brand: 'Aerion',
    brand_slug: 'aerion',
    category: 'Xe đạp Road',
    category_slug: 'road',
    min_price: 38_500_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 2,
    slug: 'vanquish-comp-mtb',
    name: 'Vanquish Comp Carbon',
    brand: 'TrailX',
    brand_slug: 'trailx',
    category: 'Xe đạp MTB',
    category_slug: 'mtb',
    min_price: 29_900_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 3,
    slug: 'nomad-tourer-pro',
    name: 'Nomad Tourer Pro',
    brand: 'VeloPath',
    brand_slug: 'velopath',
    category: 'Xe đạp Touring',
    category_slug: 'touring',
    min_price: 18_400_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1666477934090-63f55266b21c?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 4,
    slug: 'apex-aero-helmet',
    name: 'Mũ bảo hiểm Apex Aero',
    brand: 'Kinetix',
    brand_slug: 'kinetix',
    category: 'Phụ kiện',
    category_slug: 'helmet',
    min_price: 1_850_000,
    in_stock: true,
    image_url:
      'https://images.pexels.com/photos/5807629/pexels-photo-5807629.jpeg?auto=compress&cs=tinysrgb&w=900',
  },
  {
    id: 5,
    slug: 'strider-urban-hybrid',
    name: 'Strider Urban Hybrid',
    brand: 'VeloPath',
    brand_slug: 'velopath',
    category: 'Xe đạp Hybrid',
    category_slug: 'hybrid',
    min_price: 12_900_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1657103454905-dc1853cf3746?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 6,
    slug: 'summit-trail-29',
    name: 'Summit Trail 29',
    brand: 'TrailX',
    brand_slug: 'trailx',
    category: 'Xe đạp MTB',
    category_slug: 'mtb',
    min_price: 24_500_000,
    in_stock: false,
    image_url:
      'https://images.unsplash.com/photo-1600672221069-552a7f041615?auto=format&fit=crop&w=900&q=85',
  },
]
