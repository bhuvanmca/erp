import { r2 } from './money';

/** System size (kW) needed to offset a monthly consumption, rounded up to 0.1 kW. */
export function sizeFromMonthlyUnits(monthlyUnits: number, genPerKwPerDay: number): number {
  if (monthlyUnits <= 0 || genPerKwPerDay <= 0) return 0;
  return Math.ceil((monthlyUnits / (30 * genPerKwPerDay)) * 10) / 10;
}

export function panelCount(kw: number, panelWattage: number): number {
  if (kw <= 0 || panelWattage <= 0) return 0;
  return Math.ceil((kw * 1000) / panelWattage);
}

/**
 * Central financial assistance under PM Surya Ghar: Muft Bijli Yojana (residential rooftop, on-grid):
 * Rs 30,000/kW up to 2 kW, Rs 18,000 for the 3rd kW, capped at Rs 78,000 for 3 kW and above.
 * Scheme rules change, so this is only a default the user can edit on each quotation.
 */
export function pmSuryaGharSubsidy(kw: number, customerType: string, systemType: string): number {
  if (customerType !== 'RESIDENTIAL' || systemType !== 'ON_GRID' || kw <= 0) return 0;
  if (kw <= 2) return r2(30000 * kw);
  if (kw < 3) return r2(60000 + 18000 * (kw - 2));
  return 78000;
}
