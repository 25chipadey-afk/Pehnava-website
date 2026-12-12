import {
  NATIVE_CATALOG,
  indexCatalogVariants,
  validateCatalog,
  type NativeCatalog,
  type VariantMatch,
} from './catalog';

export const BAG_STORAGE_KEY = 'pehnava-styling-bag-v1';
export const MAX_BAG_ENTRIES = 50;
export const MAX_ITEM_QTY = 20;

export interface BagEntry {
  id: number;
  quantity: number;
}

export interface AddBagItemInput {
  id: number;
  quantity: number;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatInr(amount: number): string {
  return inrFormatter.format(amount);
}

export function parseStoredBag(raw: string | null): BagEntry[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const entries: BagEntry[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = Number(obj.id);
    const quantity = Number(obj.quantity);
    if (
      Number.isSafeInteger(id) &&
      id > 0 &&
      Number.isSafeInteger(quantity) &&
      quantity >= 1 &&
      quantity <= MAX_ITEM_QTY
    ) {
      entries.push({ id, quantity });
      if (entries.length >= MAX_BAG_ENTRIES) break;
    }
  }
  return entries;
}

export function addItemsToBag(
  current: BagEntry[],
  additions: AddBagItemInput[],
  variantIndex: Map<number, VariantMatch>,
): BagEntry[] {
  if (!additions.length) return [...current];

  for (const req of additions) {
    const match = variantIndex.get(req.id);
    if (!match || !match.variant.a) {
      throw new Error('Please choose an available size.');
    }
  }

  const next = current.map((e) => ({ ...e }));
  for (const req of additions) {
    const qty = Math.max(1, Math.min(MAX_ITEM_QTY, Math.trunc(req.quantity || 1)));
    const existing = next.find((e) => e.id === req.id);
    if (existing) {
      existing.quantity = Math.min(MAX_ITEM_QTY, existing.quantity + qty);
    } else if (next.length < MAX_BAG_ENTRIES) {
      next.push({ id: req.id, quantity: qty });
    }
  }
  return next;
}

export function removeItemFromBag(current: BagEntry[], variantId: number): BagEntry[] {
  return current.filter((e) => e.id !== variantId);
}

export function getBagCount(entries: BagEntry[]): number {
  return entries.reduce((sum, e) => sum + e.quantity, 0);
}

export function getBagSubtotal(
  entries: BagEntry[],
  variantIndex: Map<number, VariantMatch>,
): number {
  let total = 0;
  for (const entry of entries) {
    const match = variantIndex.get(entry.id);
    if (match) {
      total += match.item.price * entry.quantity;
    }
  }
  return total;
}

export function getBagBundleSavings(
  entries: BagEntry[],
  catalog: NativeCatalog,
  variantIndex: Map<number, VariantMatch>,
): { completedLooks: number; savings: number } {
  const qtyByItemId = new Map<string, number>();
  for (const entry of entries) {
    const match = variantIndex.get(entry.id);
    if (!match) continue;
    qtyByItemId.set(match.item.id, (qtyByItemId.get(match.item.id) ?? 0) + entry.quantity);
  }

  const itemById = new Map(catalog.items.map((it) => [it.id, it]));
  let completedLooks = 0;
  let savings = 0;

  for (const look of catalog.looks) {
    if (look.pieces.length < 2) continue;
    let minSets = Infinity;
    let lookPrice = 0;
    for (const piece of look.pieces) {
      const qty = qtyByItemId.get(piece.itemId) ?? 0;
      if (qty < minSets) minSets = qty;
      const item = itemById.get(piece.itemId);
      if (item) lookPrice += item.price;
    }
    if (minSets > 0 && Number.isFinite(minSets) && lookPrice > 0) {
      completedLooks += minSets;
      savings += Math.round(lookPrice * 0.1) * minSets;
    }
  }

  return { completedLooks, savings };
}

export function buildShortlistText(
  entries: BagEntry[],
  variantIndex: Map<number, VariantMatch>,
  catalog: NativeCatalog = NATIVE_CATALOG,
): string {
  const parts: string[] = [
    'PEHNAVA RUNWAY — STYLING SHORTLIST',
    'Reference prices; no order or payment has been placed.',
    '',
  ];
  for (const entry of entries) {
    const match = variantIndex.get(entry.id);
    if (!match) continue;
    const size = match.variant.o.join(' / ');
    parts.push(
      `${match.item.name} (${match.item.vendor}) · ${match.item.optionName}: ${size} · Quantity ${entry.quantity} · ${formatInr(match.item.price)}`,
    );
  }
  const subtotal = getBagSubtotal(entries, variantIndex);
  parts.push(`Reference subtotal: ${formatInr(subtotal)}`);
  const { savings } = getBagBundleSavings(entries, catalog, variantIndex);
  if (savings > 0) {
    parts.push(`Complete-look bundle savings (10%): -${formatInr(savings)}`);
    parts.push(`Estimated total: ${formatInr(subtotal - savings)}`);
  }
  return parts.join('\n\n');
}

export class StylingBagController {
  private catalog: NativeCatalog | null = null;
  private variantIndex: Map<number, VariantMatch> | null = null;
  private entries: BagEntry[] = [];
  private listeners = new Set<(entries: BagEntry[]) => void>();
  private toastTimer: number | null = null;

  private dialog: HTMLDialogElement | null = null;
  private openBtn: HTMLButtonElement | null = null;
  private closeBtn: HTMLButtonElement | null = null;
  private itemsEl: HTMLElement | null = null;
  private totalEl: HTMLElement | null = null;
  private exportBtn: HTMLButtonElement | null = null;
  private statusEl: HTMLElement | null = null;

  getEntries(): BagEntry[] {
    return this.entries.map((e) => ({ ...e }));
  }

  subscribe(listener: (entries: BagEntry[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.getEntries());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.getEntries();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  init(): void {
    this.dialog = document.getElementById('bag-dialog') as HTMLDialogElement | null;
    this.openBtn = document.getElementById('open-bag') as HTMLButtonElement | null;
    this.closeBtn = document.getElementById('close-bag') as HTMLButtonElement | null;
    this.itemsEl = document.getElementById('bag-items');
    this.totalEl = document.getElementById('bag-total');
    this.exportBtn = document.getElementById('export-bag') as HTMLButtonElement | null;
    this.statusEl = document.getElementById('bag-status');

    this.entries = this.loadFromStorage();
    this.syncCounters();
    this.notify();

    this.openBtn?.addEventListener('click', () => {
      try {
        this.ensureCatalog();
        this.renderDialog();
        this.dialog?.showModal();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'The product list could not load.');
      }
    });

    this.closeBtn?.addEventListener('click', () => {
      this.dialog?.close();
    });

    this.dialog?.addEventListener('click', (event) => {
      if (!this.dialog) return;
      const rect = this.dialog.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!inside) {
        this.dialog.close();
      }
    });

    this.exportBtn?.addEventListener('click', () => {
      this.exportShortlist();
    });
  }

  ensureCatalog(): Map<number, VariantMatch> {
    if (this.variantIndex) return this.variantIndex;
    if (!NATIVE_CATALOG) {
      throw new Error('The product list could not load.');
    }
    this.catalog = validateCatalog(NATIVE_CATALOG);
    this.variantIndex = indexCatalogVariants(this.catalog);
    return this.variantIndex;
  }

  async add(items: AddBagItemInput[]): Promise<void> {
    const index = this.ensureCatalog();
    this.entries = addItemsToBag(this.entries, items, index);
    this.saveToStorage();
    this.syncCounters();
    this.notify();
    if (this.dialog?.open) {
      this.renderDialog();
    }
    const toastMessage =
      items.length === 1 ? 'Piece saved to your styling bag' : 'Look saved to your styling bag';
    this.showToast(toastMessage);
  }

  showToast(message: string): void {
    if (!this.statusEl) return;
    this.statusEl.textContent = message;
    this.statusEl.classList.add('is-on');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.statusEl?.classList.remove('is-on');
      this.toastTimer = null;
    }, 2500);
  }

  private loadFromStorage(): BagEntry[] {
    try {
      return parseStoredBag(window.localStorage.getItem(BAG_STORAGE_KEY));
    } catch {
      return [];
    }
  }

  private saveToStorage(): void {
    try {
      window.localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      // Ignore storage errors (private browsing / quota)
    }
  }

  private syncCounters(): void {
    const count = String(getBagCount(this.entries));
    document.querySelectorAll<HTMLElement>('[data-cart-count]').forEach((el) => {
      el.textContent = count;
    });
  }

  private renderDialog(): void {
    if (!this.itemsEl || !this.totalEl || !this.exportBtn) return;
    const index = this.ensureCatalog();
    this.itemsEl.replaceChildren();

    const resolved = this.entries
      .map((entry) => ({ entry, match: index.get(entry.id) }))
      .filter((row): row is { entry: BagEntry; match: VariantMatch } => Boolean(row.match));

    if (resolved.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'bag-note';
      empty.textContent = 'Your styling bag is empty. Choose a size beside a piece to save it.';
      this.itemsEl.appendChild(empty);
      this.totalEl.textContent = '';
      this.exportBtn.disabled = true;
      return;
    }

    for (const { entry, match } of resolved) {
      const row = document.createElement('div');
      row.className = 'bag-row';

      const img = document.createElement('img');
      img.src = match.item.image;
      img.width = 60;
      img.height = 80;
      img.alt = match.item.name;
      row.appendChild(img);

      const details = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = match.item.name;
      details.appendChild(title);

      const meta = document.createElement('p');
      const size = match.variant.o.join(' / ');
      meta.textContent = `${match.item.optionName} ${size} · Quantity ${entry.quantity} · ${formatInr(match.item.price)}`;
      details.appendChild(meta);

      const vendor = document.createElement('p');
      vendor.className = 'bag-vendor';
      vendor.textContent = match.item.vendor;
      details.appendChild(vendor);
      row.appendChild(details);

      const removeBtn = document.createElement('button');
      removeBtn.className = 'bag-remove';
      removeBtn.type = 'button';
      removeBtn.setAttribute('aria-label', `Remove ${match.item.name}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        this.entries = removeItemFromBag(this.entries, entry.id);
        this.saveToStorage();
        this.syncCounters();
        this.notify();
        this.renderDialog();
      });
      row.appendChild(removeBtn);

      this.itemsEl.appendChild(row);
    }

    const subtotal = getBagSubtotal(this.entries, index);
    const { savings } = this.catalog
      ? getBagBundleSavings(this.entries, this.catalog, index)
      : { savings: 0 };

    this.totalEl.replaceChildren();
    if (savings > 0) {
      const subLine = document.createElement('span');
      subLine.className = 'bag-total-sub';
      subLine.textContent = `Reference subtotal ${formatInr(subtotal)}`;

      const discLine = document.createElement('span');
      discLine.className = 'bag-total-disc';
      discLine.textContent = `Complete-look bundle (10% off) −${formatInr(savings)}`;

      const finalLine = document.createElement('strong');
      finalLine.className = 'bag-total-final';
      finalLine.textContent = `Estimated total ${formatInr(subtotal - savings)}`;

      this.totalEl.append(subLine, discLine, finalLine);
    } else {
      this.totalEl.textContent = `Reference subtotal ${formatInr(subtotal)}`;
    }
    this.exportBtn.disabled = false;
  }

  private exportShortlist(): void {
    const index = this.ensureCatalog();
    if (this.entries.length === 0) return;
    const text = buildShortlistText(this.entries, index);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pehnava-outfit-shortlist.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}

export const stylingBag = new StylingBagController();
