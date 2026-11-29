/**
 * Solar add-on. Enabled per company via Settings → Modules ("solar" in CompanySetting.features).
 * - Product specs (panel Wp, inverter kW) and auto-BOM rules
 * - Sizing from monthly consumption → panels, inverter, BOM, PM Surya Ghar subsidy
 * - Site surveys on leads
 * - Solar system details on quotations / orders (via the sales-document extension hooks)
 */
import { registerSolarExtension } from './extension';

registerSolarExtension();

export { default as solarRoutes } from './routes';
