/**
 * Turns the rows of a product spreadsheet into catalogue entries. Pure: no database access, so
 * it can be unit-tested. Columns are found by their header text, not their position, so a price
 * list exported from another system imports as long as its headers are recognisable.
 */
import { SheetError, parseNumber, type Cell } from '../leads/import';

type Field =
  | 'sku' | 'name' | 'type' | 'category' | 'brand' | 'model' | 'unit' | 'hsn' | 'gstRate'
  | 'purchasePrice' | 'salePrice' | 'warrantyMonths' | 'isSerialized' | 'reorderLevel' | 'active'
  | 'openingStock' | 'openingSerials';

/** Values read from one row. A field is absent when its column is missing or the cell is blank. */
export interface ImportedProduct {
  row: number; // 1-based, as Excel shows it
  sku?: string;
  name: string;
  type?: 'GOODS' | 'SERVICE';
  category?: string;
  brand?: string;
  model?: string;
  unit?: string;
  hsn?: string;
  gstRate?: number;
  purchasePrice?: number;
  salePrice?: number;
  warrantyMonths?: number;
  isSerialized?: boolean;
  reorderLevel?: number;
  active?: boolean;
  /** Quantity on hand to bring in as opening stock. */
  openingStock?: number;
  /** Serial numbers of that opening stock, for serial-tracked products. */
  openingSerials?: string[];
}

export interface ParsedProducts {
  products: ImportedProduct[];
  errors: { row: number; reason: string }[];
  columns: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Header text → field. Order matters: the more specific tests come first. */
export function productHeader(text: string): Field | null {
  const n = norm(text);
  if (!n) return null;
  if (['sku', 'code', 'itemcode', 'productcode', 'skucode', 'partno', 'partnumber', 'articleno'].includes(n)) return 'sku';
  if (n.includes('hsn') || n.includes('sac')) return 'hsn';
  // Before the GST test: "openingstock" contains "gst".
  if (n.includes('serial') && (n.includes('opening') || n.includes('list') || n.includes('nos'))) return 'openingSerials';
  if (n.includes('opening') || ['stock', 'qty', 'quantity', 'onhand', 'qtyonhand', 'stockqty', 'currentstock', 'closingstock', 'balanceqty'].includes(n)) {
    return 'openingStock';
  }
  if ((n.includes('gst') || n.includes('tax')) && !n.includes('price') && !n.includes('amount') && !n.includes('incl')) return 'gstRate';
  if (n.includes('purchase') || n.includes('cost') || n.includes('buy')) return 'purchasePrice';
  if (n.includes('sale') || n.includes('sell') || n.includes('mrp') || n.includes('price') || n === 'rate') return 'salePrice';
  if (n.includes('warranty') || n.includes('guarantee')) return 'warrantyMonths';
  if (n.includes('serial')) return 'isSerialized';
  if (n.includes('reorder') || n.includes('minstock') || n.includes('minimumstock') || n.includes('minqty')) return 'reorderLevel';
  if (n.includes('category') || n.includes('group')) return 'category';
  if (['brand', 'make', 'manufacturer', 'company'].includes(n)) return 'brand';
  if (n.includes('model')) return 'model';
  if (['unit', 'units', 'uom', 'unitofmeasure'].includes(n)) return 'unit';
  if (['type', 'producttype', 'itemtype', 'goodsorservice', 'goodsservice'].includes(n)) return 'type';
  if (['active', 'status', 'enabled'].includes(n)) return 'active';
  if (n.includes('name') || n.includes('product') || n.includes('item') || n.includes('description') || n.includes('particular')) return 'name';
  return null;
}

const text = (v: Cell | undefined): string | undefined => {
  if (v == null || typeof v === 'boolean') return undefined;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s || undefined;
};

const yes = (v: Cell | undefined): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const t = text(v)?.toLowerCase();
  if (!t) return undefined;
  if (['yes', 'y', 'true', '1', 'active', 'on'].includes(t)) return true;
  if (['no', 'n', 'false', '0', 'inactive', 'off'].includes(t)) return false;
  return undefined;
};

/** "18%", 18, or 0.18 (an Excel percentage cell) → 18. */
export function parseGst(v: Cell | undefined): number | undefined {
  const n = parseNumber(v);
  if (n == null) return undefined;
  return n > 0 && n < 1 ? Math.round(n * 10000) / 100 : n;
}

/** 24, "24 months", "5 years", "5 yrs" → months. */
export function parseWarranty(v: Cell | undefined): number | undefined {
  const n = parseNumber(v);
  if (n == null) return undefined;
  return /y(ea)?r/i.test(text(v) ?? '') ? Math.round(n * 12) : Math.round(n);
}

/** "service", "SAC", "labour" → SERVICE; "goods", "product", "material" → GOODS. */
function productType(v: Cell | undefined): 'GOODS' | 'SERVICE' | undefined {
  const t = text(v)?.toLowerCase();
  if (!t) return undefined;
  if (/serv|sac|labou?r|install|job/.test(t)) return 'SERVICE';
  if (/good|product|material|item|stock/.test(t)) return 'GOODS';
  return undefined;
}

/** A SKU made from a name: "Mono PERC Module 540 Wp" → "MONO-PERC-MODULE-540-WP". */
export function skuFromName(name: string): string {
  return (
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30)
      .replace(/-+$/, '') || 'ITEM'
  );
}

const MAX_ROWS = 5000;

export function parseProductSheet(rows: Cell[][]): ParsedProducts {
  if (rows.length > MAX_ROWS) throw new SheetError(`The sheet has ${rows.length} rows; import at most ${MAX_ROWS} at a time.`);

  // Header row: the first of the top 10 rows that names a product-name column and at least one other known column.
  let headerIdx = -1;
  let fields = new Map<number, Field>();
  for (let r = 0; r < Math.min(rows.length, 10) && headerIdx < 0; r++) {
    const f = new Map<number, Field>();
    (rows[r] ?? []).forEach((cell, col) => {
      const h = text(cell);
      const field = h && productHeader(h);
      if (field && ![...f.values()].includes(field)) f.set(col, field); // first column wins
    });
    if ([...f.values()].includes('name') && f.size >= 2) {
      headerIdx = r;
      fields = f;
    }
  }
  if (headerIdx < 0) throw new SheetError('Could not find the header row. The first rows should have column names such as "Name", "Unit", "GST %" and "Sale price".');

  const col = (field: Field) => [...fields.entries()].find(([, f]) => f === field)?.[0];
  const columns = [...fields.keys()].map((c) => text(rows[headerIdx][c])!);
  const products: ImportedProduct[] = [];
  const errors: ParsedProducts['errors'] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const get = (field: Field) => {
      const c = col(field);
      return c === undefined ? undefined : row[c];
    };
    const rowNo = r + 1;
    const name = text(get('name'));
    const sku = text(get('sku'))?.toUpperCase();
    if (!name) {
      if (sku || row.some((c) => text(c))) errors.push({ row: rowNo, reason: 'No product name' });
      continue;
    }
    if (name.length < 2) {
      errors.push({ row: rowNo, reason: `Name "${name}" is too short` });
      continue;
    }

    const p: ImportedProduct = { row: rowNo, name };
    if (sku) p.sku = sku;
    const set = <K extends keyof ImportedProduct>(k: K, v: ImportedProduct[K] | undefined) => {
      if (v !== undefined) p[k] = v;
    };
    set('category', text(get('category')));
    set('brand', text(get('brand')));
    set('model', text(get('model')));
    set('unit', text(get('unit')));
    set('hsn', text(get('hsn'))?.replace(/\.0+$/, ''));
    set('type', productType(get('type')) ?? (p.hsn?.startsWith('99') ? 'SERVICE' : undefined));
    set('gstRate', parseGst(get('gstRate')));
    set('purchasePrice', parseNumber(get('purchasePrice')) ?? undefined);
    set('salePrice', parseNumber(get('salePrice')) ?? undefined);
    set('warrantyMonths', parseWarranty(get('warrantyMonths')));
    set('isSerialized', yes(get('isSerialized')));
    set('reorderLevel', parseNumber(get('reorderLevel')) ?? undefined);
    set('active', yes(get('active')));
    set('openingStock', parseNumber(get('openingStock')) ?? undefined);
    const serials = text(get('openingSerials'))?.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    if (serials?.length) p.openingSerials = [...new Set(serials)];

    if (p.gstRate !== undefined && (p.gstRate < 0 || p.gstRate > 40)) {
      errors.push({ row: rowNo, reason: `GST ${p.gstRate}% is not a valid rate` });
      continue;
    }
    products.push(p);
  }
  return { products, errors, columns };
}
