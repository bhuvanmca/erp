import { prisma } from '../../lib/prisma';
import { badRequest } from '../../lib/http';
import { r2, r3 } from '../../lib/money';
import { panelCount, pmSuryaGharSubsidy, sizeFromMonthlyUnits } from '../../lib/solar';
import type { ItemInput } from '../quotations/service';

export async function getSolarSettings() {
  return prisma.solarSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

export interface SizingInput {
  monthlyUnits?: number | null;
  systemKw?: number | null; // overrides consumption-based sizing
  panelProductId: number;
  inverterProductId?: number | null;
  batteryProductId?: number | null;
  batteryQty?: number | null;
  customerType: string;
  systemType: 'ON_GRID' | 'OFF_GRID' | 'HYBRID';
}

type ProductWithSpec = Awaited<ReturnType<typeof loadCatalog>>[number];

const loadCatalog = () =>
  prisma.product.findMany({ where: { active: true, solarSpec: { isNot: null } }, include: { solarSpec: true } });

const toItem = (p: ProductWithSpec, qty: number, description?: string): ItemInput => ({
  productId: p.id,
  description: description ?? [p.name, p.brand && !p.name.includes(p.brand) ? `(${p.brand})` : null].filter(Boolean).join(' '),
  hsn: p.hsn,
  qty,
  unit: p.unit,
  rate: Number(p.salePrice),
  discountPct: 0,
  gstRate: Number(p.gstRate),
});

/**
 * Sizes a system and builds its bill of materials:
 * panels for the target kW, a matching inverter, optional batteries, then every product whose solar
 * spec has an auto-BOM rule (qty = kW × bomPerKw + bomPerSystem), e.g. structure, cables, ACDB, installation.
 */
export async function sizeSystem(input: SizingInput) {
  const settings = await getSolarSettings();
  const catalog = await loadCatalog();

  const targetKw = input.systemKw && input.systemKw > 0 ? input.systemKw : sizeFromMonthlyUnits(input.monthlyUnits ?? 0, Number(settings.genPerKwPerDay));
  if (targetKw <= 0) throw badRequest('Enter the monthly units consumed or a system size in kW');

  const panel = catalog.find((p) => p.id === input.panelProductId);
  if (!panel?.solarSpec || panel.solarSpec.component !== 'PANEL' || !panel.solarSpec.wattage) {
    throw badRequest('Choose a panel product that has its wattage set (Solar specs)');
  }
  const panels = panelCount(targetKw, panel.solarSpec.wattage);
  const systemKw = r2((panels * panel.solarSpec.wattage) / 1000);

  const items: ItemInput[] = [toItem(panel, panels, `${panel.name} - ${panel.solarSpec.wattage} Wp`)];
  const warnings: string[] = [];

  const inverters = catalog
    .filter((p) => p.solarSpec?.component === 'INVERTER' && p.solarSpec.capacityKw)
    .sort((a, b) => Number(a.solarSpec!.capacityKw) - Number(b.solarSpec!.capacityKw));
  let inverter = input.inverterProductId ? catalog.find((p) => p.id === input.inverterProductId) : undefined;
  // Smallest inverter that covers the array; DC/AC up to 1.2 is normal for rooftop systems.
  if (!inverter) inverter = inverters.find((p) => Number(p.solarSpec!.capacityKw) * 1.2 >= systemKw) ?? inverters.at(-1);
  if (inverter) {
    items.push(toItem(inverter, 1));
    const cap = Number(inverter.solarSpec?.capacityKw ?? 0);
    if (cap && cap * 1.2 < systemKw) warnings.push(`Inverter ${cap} kW is undersized for a ${systemKw} kWp array`);
  } else warnings.push('No inverter with a kW rating in the catalogue; add one manually');

  if (input.systemType !== 'ON_GRID' && input.batteryProductId) {
    const battery = catalog.find((p) => p.id === input.batteryProductId);
    if (battery) items.push(toItem(battery, Math.max(1, input.batteryQty ?? 1)));
  } else if (input.systemType !== 'ON_GRID') warnings.push('Off-grid / hybrid systems need batteries; choose a battery');

  for (const p of catalog) {
    const s = p.solarSpec!;
    if (['PANEL', 'INVERTER', 'BATTERY'].includes(s.component)) continue;
    const perKw = Number(s.bomPerKw ?? 0);
    const perSystem = Number(s.bomPerSystem ?? 0);
    if (!perKw && !perSystem) continue;
    let qty = r3(perKw * systemKw + perSystem);
    if (['Nos', 'Set', 'Pcs'].includes(p.unit)) qty = Math.ceil(qty);
    if (qty > 0) items.push(toItem(p, qty));
  }

  const subsidyAmount = settings.subsidyEnabled ? pmSuryaGharSubsidy(systemKw, input.customerType, input.systemType) : 0;
  const expectedMonthlyUnits = Math.round(systemKw * Number(settings.genPerKwPerDay) * 30);
  return { targetKw, systemKw, panelCount: panels, subsidyAmount, expectedMonthlyUnits, items, warnings };
}
