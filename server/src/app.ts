import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config';
import { requireAuth } from './middleware/auth';
import { maintenanceGate } from './lib/system';
import { errorHandler, notFoundHandler } from './middleware/error';
import authRoutes from './modules/auth/routes';
import userRoutes from './modules/users/routes';
import roleRoutes from './modules/roles/routes';
import settingsRoutes from './modules/settings/routes';
import { categoryRoutes, productRoutes, customerRoutes, supplierRoutes, warehouseRoutes } from './modules/masters/routes';
import leadRoutes from './modules/leads/routes';
import quotationRoutes, { publicQuotationRoutes } from './modules/quotations/routes';
import orderRoutes from './modules/orders/routes';
import executionRoutes from './modules/execution/routes';
import inventoryRoutes from './modules/inventory/routes';
import purchaseRoutes from './modules/purchase/routes';
import dashboardRoutes from './modules/dashboard/routes';
import adminRoutes from './modules/admin/routes';
// Add-on modules (each guards its own routes with requireFeature)
import { solarRoutes } from './modules/solar';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Nginx in production
  app.use(helmet());
  if (config.corsOrigins.length) app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRoutes);
  // Customer-facing links (signed token in the URL instead of a login)
  app.use('/api/public/quotations', publicQuotationRoutes);

  const api = express.Router();
  api.use(requireAuth);
  api.use(maintenanceGate);
  api.use('/users', userRoutes);
  api.use('/roles', roleRoutes);
  api.use('/settings', settingsRoutes);
  api.use('/categories', categoryRoutes);
  api.use('/products', productRoutes);
  api.use('/customers', customerRoutes);
  api.use('/suppliers', supplierRoutes);
  api.use('/warehouses', warehouseRoutes);
  api.use('/leads', leadRoutes);
  api.use('/quotations', quotationRoutes);
  api.use('/orders', orderRoutes);
  api.use('/execution', executionRoutes);
  api.use('/inventory', inventoryRoutes);
  api.use('/purchase-orders', purchaseRoutes);
  api.use('/dashboard', dashboardRoutes);
  api.use('/admin', adminRoutes);
  api.use('/solar', solarRoutes);
  app.use('/api', api);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
