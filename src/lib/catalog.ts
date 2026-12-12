export interface CatalogVariant {
  id: number;
  a: boolean;
  o: string[];
}

export interface CatalogItem {
  id: string;
  name: string;
  vendor: string;
  optionName: string;
  price: number;
  image: string;
  sizes: string[];
  variants: CatalogVariant[];
}

export interface LookPin {
  itemId: string;
  leftPct: number;
  topPct: number;
  tag?: string;
}

export interface CatalogLook {
  key: string;
  name: string;
  description: string;
  image640: string;
  image1080: string;
  pieces: LookPin[];
}

export interface NativeCatalog {
  brand: string;
  looks: CatalogLook[];
  items: CatalogItem[];
}

export interface VariantMatch {
  item: CatalogItem;
  variant: CatalogVariant;
}

const ASSET_BASE = '/src/assets/pehnava';

function makeVariants(baseId: number, sizes: string[]): CatalogVariant[] {
  return sizes.map((size, idx) => ({
    id: baseId + idx,
    a: true,
    o: [size],
  }));
}

const APPAREL_SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const FOOTWEAR_SIZES = ['36', '37', '38', '39', '40', '41'];
const DUPATTA_SIZES = ['2.25m', '2.5m'];
const ONE_SIZE = ['One Size'];

export const NATIVE_CATALOG: NativeCatalog = {
  brand: 'Pehnava',
  looks: [
    {
      key: 'zardozi',
      name: 'Zardozi Evening',
      description: 'Crimson organza layered with hand-embroidered zardozi.',
      image640: `${ASSET_BASE}/model-1-640.webp`,
      image1080: `${ASSET_BASE}/model-1-1080.webp`,
      pieces: [
        { itemId: 'zardozi-cape-jacket', leftPct: 40, topPct: 30 },
        { itemId: 'crimson-pleated-bustier', leftPct: 53, topPct: 31 },
        { itemId: 'organza-lehenga-skirt', leftPct: 50, topPct: 65 },
      ],
    },
    {
      key: 'saffron',
      name: 'Saffron Sangeet',
      description: 'Tangerine raw silk paired with a heritage bandhani drape.',
      image640: `${ASSET_BASE}/model-2-640.webp`,
      image1080: `${ASSET_BASE}/model-2-1080.webp`,
      pieces: [
        { itemId: 'tangerine-zari-choli', leftPct: 50, topPct: 32 },
        { itemId: 'bandhani-brocade-dupatta', leftPct: 69, topPct: 54, tag: 'New' },
        { itemId: 'saffron-gota-lehenga', leftPct: 47, topPct: 74 },
      ],
    },
    {
      key: 'bridal',
      name: 'Royal Bridal',
      description: 'Heirloom crimson bridal lehenga finished with scalloped zari.',
      image640: `${ASSET_BASE}/model-3-640.webp`,
      image1080: `${ASSET_BASE}/model-3-1080.webp`,
      pieces: [
        { itemId: 'sheer-yoke-bridal-choli', leftPct: 51, topPct: 31 },
        { itemId: 'crimson-zardozi-lehenga', leftPct: 51, topPct: 67, tag: 'New' },
        { itemId: 'scalloped-bridal-dupatta', leftPct: 34, topPct: 56 },
      ],
    },
    {
      key: 'jaipur',
      name: 'Jaipur Courtyard',
      description: 'Terracotta kalamkari prints styled with a floral potli.',
      image640: `${ASSET_BASE}/model-4-640.webp`,
      image1080: `${ASSET_BASE}/model-4-1080.webp`,
      pieces: [
        { itemId: 'kalamkari-paisley-kurta', leftPct: 50, topPct: 39 },
        { itemId: 'embroidered-floral-potli', leftPct: 30, topPct: 67 },
        { itemId: 'gold-zari-juttis', leftPct: 44, topPct: 92 },
      ],
    },
    {
      key: 'coral',
      name: 'Coral Mehndi',
      description: 'Rose-coral embroidered kurta with handloom striped trousers and organza drape.',
      image640: `${ASSET_BASE}/model-5-640.webp`,
      image1080: `${ASSET_BASE}/model-5-1080.webp`,
      pieces: [
        { itemId: 'rose-coral-kurta', leftPct: 50, topPct: 41 },
        { itemId: 'handloom-striped-salwar', leftPct: 52, topPct: 74 },
        { itemId: 'sheer-coral-dupatta', leftPct: 66, topPct: 45 },
      ],
    },
    {
      key: 'artisan',
      name: 'Artisan Loom',
      description: 'Espresso handloom linen three-piece tailored with woven tribal trim.',
      image640: `${ASSET_BASE}/model-6-640.webp`,
      image1080: `${ASSET_BASE}/model-6-1080.webp`,
      pieces: [
        { itemId: 'tribal-lapel-jacket', leftPct: 41, topPct: 36, tag: 'New' },
        { itemId: 'espresso-linen-top', leftPct: 49, topPct: 34 },
        { itemId: 'espresso-linen-palazzo', leftPct: 53, topPct: 76 },
      ],
    },
    {
      key: 'haldi',
      name: 'Haldi Sun',
      description: 'Marigold handloom cotton detailed in white chikankari.',
      image640: `${ASSET_BASE}/model-7-640.webp`,
      image1080: `${ASSET_BASE}/model-7-1080.webp`,
      pieces: [
        { itemId: 'marigold-chikankari-kurta', leftPct: 53, topPct: 38 },
        { itemId: 'marigold-chikankari-trousers', leftPct: 57, topPct: 79 },
        { itemId: 'chikankari-scalloped-dupatta', leftPct: 36, topPct: 58 },
      ],
    },
  ],
  items: [
    // Look 1 (Folder 1)
    {
      id: 'zardozi-cape-jacket',
      name: 'Zardozi Embroidered Cape Jacket',
      vendor: 'Pehnava Atelier',
      optionName: 'Size',
      price: 18500,
      image: `${ASSET_BASE}/prod-1-1.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(810101, APPAREL_SIZES),
    },
    {
      id: 'crimson-pleated-bustier',
      name: 'Crimson Pleated Bustier',
      vendor: 'Pehnava Atelier',
      optionName: 'Size',
      price: 6500,
      image: `${ASSET_BASE}/prod-1-2.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(810201, APPAREL_SIZES),
    },
    {
      id: 'organza-lehenga-skirt',
      name: 'Organza Flared Lehenga Skirt',
      vendor: 'Pehnava Atelier',
      optionName: 'Size',
      price: 24000,
      image: `${ASSET_BASE}/prod-1-3.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(810301, APPAREL_SIZES),
    },
    // Look 2 (Folder 2)
    {
      id: 'tangerine-zari-choli',
      name: 'Tangerine Zari Silk Choli',
      vendor: 'Pehnava Festive',
      optionName: 'Size',
      price: 9500,
      image: `${ASSET_BASE}/prod-2-1.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(810401, APPAREL_SIZES),
    },
    {
      id: 'bandhani-brocade-dupatta',
      name: 'Bandhani Brocade Dupatta',
      vendor: 'Pehnava Heritage',
      optionName: 'Length',
      price: 8500,
      image: `${ASSET_BASE}/prod-2-2.webp`,
      sizes: DUPATTA_SIZES,
      variants: makeVariants(810501, DUPATTA_SIZES),
    },
    {
      id: 'saffron-gota-lehenga',
      name: 'Saffron Gota Patti Lehenga',
      vendor: 'Pehnava Festive',
      optionName: 'Size',
      price: 32000,
      image: `${ASSET_BASE}/prod-2-3.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(810601, APPAREL_SIZES),
    },
    // Look 3 (Folder 3)
    {
      id: 'sheer-yoke-bridal-choli',
      name: 'Sheer-Yoke Bridal Choli',
      vendor: 'Pehnava Bridal',
      optionName: 'Size',
      price: 12000,
      image: `${ASSET_BASE}/prod-3-1.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(810701, APPAREL_SIZES),
    },
    {
      id: 'crimson-zardozi-lehenga',
      name: 'Crimson Zardozi Bridal Lehenga',
      vendor: 'Pehnava Bridal',
      optionName: 'Size',
      price: 48000,
      image: `${ASSET_BASE}/prod-3-2.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(810801, APPAREL_SIZES),
    },
    {
      id: 'scalloped-bridal-dupatta',
      name: 'Scalloped Zari Bridal Dupatta',
      vendor: 'Pehnava Bridal',
      optionName: 'Length',
      price: 10000,
      image: `${ASSET_BASE}/prod-3-3.webp`,
      sizes: DUPATTA_SIZES,
      variants: makeVariants(810901, DUPATTA_SIZES),
    },
    // Look 4 (Folder 4 currently empty in Drive — keeping cropped lookbook thumbnails)
    {
      id: 'kalamkari-paisley-kurta',
      name: 'Kalamkari Paisley Printed Kurta',
      vendor: 'Pehnava Pret',
      optionName: 'Size',
      price: 5800,
      image: `${ASSET_BASE}/prod-kalamkari-kurta.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(811001, APPAREL_SIZES),
    },
    {
      id: 'embroidered-floral-potli',
      name: 'Embroidered Floral Potli Bag',
      vendor: 'Pehnava Accessories',
      optionName: 'Size',
      price: 2900,
      image: `${ASSET_BASE}/prod-floral-potli.webp`,
      sizes: ONE_SIZE,
      variants: makeVariants(811101, ONE_SIZE),
    },
    {
      id: 'gold-zari-juttis',
      name: 'Gold Zari Embroidered Juttis',
      vendor: 'Pehnava Footwear',
      optionName: 'Shoe size',
      price: 3400,
      image: `${ASSET_BASE}/prod-gold-juttis.webp`,
      sizes: FOOTWEAR_SIZES,
      variants: makeVariants(811201, FOOTWEAR_SIZES),
    },
    // Look 5 (Folder 5)
    {
      id: 'rose-coral-kurta',
      name: 'Rose-Coral Embroidered Kurta',
      vendor: 'Pehnava Pret',
      optionName: 'Size',
      price: 6400,
      image: `${ASSET_BASE}/prod-5-1.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(811301, APPAREL_SIZES),
    },
    {
      id: 'handloom-striped-salwar',
      name: 'Handloom Striped Salwar Trousers',
      vendor: 'Pehnava Pret',
      optionName: 'Size',
      price: 3800,
      image: `${ASSET_BASE}/prod-5-2.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(811401, APPAREL_SIZES),
    },
    {
      id: 'sheer-coral-dupatta',
      name: 'Sheer Coral Organza Dupatta',
      vendor: 'Pehnava Pret',
      optionName: 'Length',
      price: 3200,
      image: `${ASSET_BASE}/prod-5-3.webp`,
      sizes: DUPATTA_SIZES,
      variants: makeVariants(812001, DUPATTA_SIZES),
    },
    // Look 6 (Folder 6)
    {
      id: 'tribal-lapel-jacket',
      name: 'Tribal-Lapel Handloom Linen Jacket',
      vendor: 'Pehnava Loom',
      optionName: 'Size',
      price: 9200,
      image: `${ASSET_BASE}/prod-6-1.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(811501, APPAREL_SIZES),
    },
    {
      id: 'espresso-linen-top',
      name: 'Espresso Handloom Inner Top',
      vendor: 'Pehnava Loom',
      optionName: 'Size',
      price: 3400,
      image: `${ASSET_BASE}/prod-6-2.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(812101, APPAREL_SIZES),
    },
    {
      id: 'espresso-linen-palazzo',
      name: 'Espresso Wide-Leg Linen Palazzo',
      vendor: 'Pehnava Loom',
      optionName: 'Size',
      price: 4600,
      image: `${ASSET_BASE}/prod-6-3.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(811601, APPAREL_SIZES),
    },
    // Look 7 (Folder 7)
    {
      id: 'marigold-chikankari-kurta',
      name: 'Marigold Chikankari Kurta',
      vendor: 'Pehnava Festive',
      optionName: 'Size',
      price: 7600,
      image: `${ASSET_BASE}/prod-7-1.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(811801, APPAREL_SIZES),
    },
    {
      id: 'marigold-chikankari-trousers',
      name: 'Marigold Chikankari Trousers',
      vendor: 'Pehnava Festive',
      optionName: 'Size',
      price: 4200,
      image: `${ASSET_BASE}/prod-7-2.webp`,
      sizes: APPAREL_SIZES,
      variants: makeVariants(812201, APPAREL_SIZES),
    },
    {
      id: 'chikankari-scalloped-dupatta',
      name: 'Chikankari Scalloped Dupatta',
      vendor: 'Pehnava Festive',
      optionName: 'Length',
      price: 3900,
      image: `${ASSET_BASE}/prod-7-3.webp`,
      sizes: DUPATTA_SIZES,
      variants: makeVariants(811901, DUPATTA_SIZES),
    },
  ],
};

export function validateCatalog(raw: unknown): NativeCatalog {
  if (!raw || typeof raw !== 'object') {
    throw new Error('The product list is unavailable.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    throw new Error('The product list is unavailable.');
  }
  for (const item of obj.items) {
    if (!item || typeof item !== 'object') {
      throw new Error('The product list is unavailable.');
    }
    const it = item as Record<string, unknown>;
    if (
      typeof it.id !== 'string' ||
      !it.id ||
      typeof it.name !== 'string' ||
      !it.name ||
      typeof it.price !== 'number' ||
      !Number.isFinite(it.price) ||
      it.price < 0 ||
      !Array.isArray(it.variants)
    ) {
      throw new Error('The product list is unavailable.');
    }
    for (const v of it.variants) {
      if (!v || typeof v !== 'object') {
        throw new Error('The product list is unavailable.');
      }
      const vr = v as Record<string, unknown>;
      if (
        typeof vr.id !== 'number' ||
        !Number.isSafeInteger(vr.id) ||
        typeof vr.a !== 'boolean' ||
        !Array.isArray(vr.o) ||
        !vr.o.every((opt) => typeof opt === 'string')
      ) {
        throw new Error('The product list is unavailable.');
      }
    }
  }
  return raw as NativeCatalog;
}

export function indexCatalogVariants(catalog: NativeCatalog): Map<number, VariantMatch> {
  const map = new Map<number, VariantMatch>();
  for (const item of catalog.items) {
    for (const variant of item.variants) {
      map.set(variant.id, { item, variant });
    }
  }
  return map;
}
