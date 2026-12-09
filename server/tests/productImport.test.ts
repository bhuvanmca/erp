import { describe, expect, it } from 'vitest';
import { parseGst, parseProductSheet, parseWarranty, productHeader, skuFromName } from '../src/modules/masters/productImport';

describe('product import', () => {
  it('recognises common header names', () => {
    expect(productHeader('Item Code')).toBe('sku');
    expect(productHeader('Product Name')).toBe('name');
    expect(productHeader('GST Rate')).toBe('gstRate');
    expect(productHeader('GST %')).toBe('gstRate');
    expect(productHeader('HSN/SAC')).toBe('hsn');
    expect(productHeader('Purchase Price')).toBe('purchasePrice');
    expect(productHeader('Selling Price')).toBe('salePrice');
    expect(productHeader('MRP')).toBe('salePrice');
    expect(productHeader('UOM')).toBe('unit');
    expect(productHeader('Make')).toBe('brand');
    expect(productHeader('Warranty (years)')).toBe('warrantyMonths');
    expect(productHeader('Serial No. tracking')).toBe('isSerialized');
  });

  it('reads GST, warranty and SKUs the way people type them', () => {
    expect(parseGst('18%')).toBe(18);
    expect(parseGst(0.05)).toBe(5);
    expect(parseGst(12)).toBe(12);
    expect(parseWarranty('5 years')).toBe(60);
    expect(parseWarranty(24)).toBe(24);
    expect(skuFromName('Mono PERC Module 540 Wp')).toBe('MONO-PERC-MODULE-540-WP');
  });

  it('parses rows under a header that is not on the first line', () => {
    const rows = [
      ['Price list Dec 2026', null, null, null, null, null],
      ['Code', 'Product', 'Category', 'HSN', 'GST %', 'Rate'],
      ['pv-540', 'Solar panel 540 Wp', 'Panels', 8541, '5%', 'Rs. 15,500'],
      [null, 'Installation', 'Services', '995461', 18, 3000],
      [null, null, null, null, null, null],
      ['x1', null, null, null, null, null],
      [null, 'Bad tax item', null, null, 55, 10],
    ];
    const r = parseProductSheet(rows);
    expect(r.columns).toEqual(['Code', 'Product', 'Category', 'HSN', 'GST %', 'Rate']);
    expect(r.products).toEqual([
      { row: 3, sku: 'PV-540', name: 'Solar panel 540 Wp', category: 'Panels', hsn: '8541', gstRate: 5, salePrice: 15500 },
      { row: 4, name: 'Installation', category: 'Services', hsn: '995461', type: 'SERVICE', gstRate: 18, salePrice: 3000 },
    ]);
    expect(r.errors).toEqual([
      { row: 6, reason: 'No product name' },
      { row: 7, reason: 'GST 55% is not a valid rate' },
    ]);
  });

  it('reads opening stock and its serial numbers', () => {
    expect(productHeader('Opening stock')).toBe('openingStock');
    expect(productHeader('Qty')).toBe('openingStock');
    expect(productHeader('Opening serials')).toBe('openingSerials');
    expect(productHeader('Track serial numbers')).toBe('isSerialized');
    const r = parseProductSheet([
      ['Name', 'Track serial numbers', 'Opening stock', 'Opening serials'],
      ['Inverter 5 kW', 'Yes', 2, 'INV001, INV002; INV002'],
      ['Cable 4 sq.mm', 'No', '150.5', null],
    ]);
    expect(r.products).toEqual([
      { row: 2, name: 'Inverter 5 kW', isSerialized: true, openingStock: 2, openingSerials: ['INV001', 'INV002'] },
      { row: 3, name: 'Cable 4 sq.mm', isSerialized: false, openingStock: 150.5 },
    ]);
  });

  it('refuses a sheet without a recognisable header', () => {
    expect(() => parseProductSheet([['a', 'b'], ['c', 'd']])).toThrow(/header row/);
  });
});
