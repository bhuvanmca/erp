# ERP: generic business core + solar add-on

Web-based ERP for a trading / installation business, with an optional **Solar** module for solar panel sales and installation companies.

**Core:** role-based users, company settings, products and categories, customers, suppliers, warehouses, leads with call history and
duplicate-number warnings (importable from the office's enquiry spreadsheet: Leads → Import from Excel),
GST quotations (CGST+SGST or IGST, PDF, approval, revisions), sales orders, material issue, stock ledger with serial numbers,
purchase orders and goods receipt, and a dashboard.

**Solar add-on** (Settings → Add-on modules): system sizing from the monthly electricity bill, auto bill-of-materials,
EB details and site location on leads, site surveys, PM Surya Ghar subsidy estimate, solar details on quotes, orders and PDFs, and kW dashboards.

| Part | Tech |
|------|------|
| API | Node.js 22, Express 5, TypeScript, Prisma, PostgreSQL 16, Zod, JWT |
| Web | React 18, Vite, Ant Design, TanStack Query, Recharts |
| Run | Docker Compose (works on Raspberry Pi / arm64) |

## Deploy

See [deploy/DEPLOY.md](deploy/DEPLOY.md).

## Develop locally (optional)

```bash
npm install
npm run db:up                 # PostgreSQL in Docker on 127.0.0.1:5433
cp server/.env.example server/.env   # then set JWT secrets
npm run db:migrate -w server  # apply migrations
npm run db:seed -w server
npm run dev                   # API :4000, web :5173
npm test                      # unit tests
```

## Layout

```
server/  prisma/schema.prisma, prisma/migrations, prisma/seed.ts
         src/modules/<module>/routes.ts (+ service.ts)   core modules
         src/modules/solar/                              solar add-on
         src/lib/                                        GST, numbering, PDF, permissions, extensions
client/  src/pages/<module>/   src/modules/solar/   src/components/
deploy/  DEPLOY.md, backup.sh
```

Add-ons plug into core sales documents through `server/src/lib/extensions.ts` and are switched on per company via `CompanySetting.features`.
