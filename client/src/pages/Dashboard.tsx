import { Card, Col, Empty, Row, Spin, Statistic, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { inr, inrShort } from '../lib/format';
import { PageHeader } from '../components/common';
import SolarDashboard from '../modules/solar/SolarDashboard';
import { VIEW_CUSTOMER_TYPES, fyText, useViewFilter } from '../lib/viewFilter';

const Tile = ({ title, value, to, suffix }: { title: string; value: React.ReactNode; to?: string; suffix?: string }) => (
  <Col xs={12} md={8} xl={6}>
    <Card size="small" hoverable={!!to}>
      {to ? (
        <Link to={to}>
          <Statistic title={title} value={value as string} suffix={suffix} />
        </Link>
      ) : (
        <Statistic title={title} value={value as string} suffix={suffix} />
      )}
    </Card>
  </Col>
);

export default function Dashboard() {
  const { user, hasFeature } = useAuth();
  const vf = useViewFilter();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', vf.params],
    queryFn: async () => (await api.get('/dashboard', { params: vf.params })).data,
    placeholderData: (p) => p,
  });

  if (isLoading) return <Spin />;
  const d = data ?? {};
  const nothing = !d.leads && !d.quotations && !d.orders && !d.inventory && !d.purchase;
  const fyName = vf.fy ? fyText(vf.fy) : 'this financial year';
  const typeName = VIEW_CUSTOMER_TYPES.find((t) => t.value === vf.customerType)?.label;
  const filtered = [vf.fy ? fyText(vf.fy) : null, typeName ? `${typeName} customers` : null].filter(Boolean).join(' · ');

  return (
    <>
      <PageHeader title={`Welcome, ${user?.name?.split(' ')[0]}`} sub={[dayjs().format('dddd, D MMMM YYYY'), filtered && `Showing ${filtered}`].filter(Boolean).join(' · ')} />
      {nothing && <Empty description="Nothing to show for your role yet." />}
      <Row gutter={[12, 12]}>
        {d.leads && (
          <>
            <Tile title="Open leads" value={d.leads.open} to="/leads" />
            <Tile title="Follow-ups due today" value={d.leads.dueToday} to="/leads?due=today" />
            <Tile title="New leads this month" value={d.leads.newThisMonth} />
          </>
        )}
        {d.quotations && (
          <>
            <Tile title="Quotation pipeline" value={inrShort(d.quotations.pipelineValue)} to="/quotations" />
            <Tile title="Quotes awaiting approval" value={d.quotations.awaitingApproval} to="/quotations?status=SENT" />
            <Tile title={vf.fy ? `Quote conversion (${fyText(vf.fy)})` : 'Quote conversion (FY)'} value={d.quotations.conversionRate ?? '—'} suffix={d.quotations.conversionRate != null ? '%' : undefined} />
          </>
        )}
        {d.orders && (
          <>
            <Tile title="Orders this month" value={inrShort(d.orders.monthValue)} to="/orders" />
            <Tile title={`Orders ${vf.fy ? `in ${fyName}` : fyName}`} value={inrShort(d.orders.fyValue)} />
            <Tile title="Open orders" value={d.orders.open} to="/orders?status=CONFIRMED,IN_PROGRESS" />
          </>
        )}
        {d.inventory && (
          <>
            <Tile title="Stock value" value={inrShort(d.inventory.stockValue)} to="/inventory/stock" />
            <Tile title="Low-stock items" value={d.inventory.lowStock} to="/inventory/stock?low=1" />
          </>
        )}
        {d.purchase && <Tile title="Open purchase orders" value={`${d.purchase.open} · ${inrShort(d.purchase.openValue)}`} to="/purchase-orders" />}
      </Row>

      {hasFeature('solar') && <SolarDashboard />}

      {d.orders && (
        <Card size="small" style={{ marginTop: 16 }} title={vf.fy ? `Order value by month, ${fyText(vf.fy)}` : 'Order value, last 6 months'}>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={d.orders.monthly.map((m: any) => ({ ...m, label: dayjs(`${m.key}-01`).format('MMM YY') }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" />
                <YAxis tickFormatter={(v) => inrShort(v)} width={80} />
                <Tooltip formatter={(v: number) => inr(v)} />
                <Bar dataKey="value" name="Order value" fill="#1f6feb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Typography.Text type="secondary">Cancelled orders excluded.</Typography.Text>
        </Card>
      )}
    </>
  );
}
