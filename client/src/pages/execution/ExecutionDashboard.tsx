import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Col, Empty, Input, Progress, Row, Select, Space, Spin, Statistic, Table, Tag, Tooltip, Typography } from 'antd';
import { CheckCircleFilled, ClockCircleOutlined, MinusOutlined, WarningFilled } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import dayjs from 'dayjs';
import { api } from '../../api/client';
import { PageHeader, StatusTag } from '../../components/common';
import { date } from '../../lib/format';

type StageKey = 'site-visits' | 'data-collections' | 'material-orders' | 'installations' | 'post-installations' | 'warranties';
type StageState = 'NONE' | 'ACTIVE' | 'DONE';

const STAGES: { key: StageKey; label: string; short: string }[] = [
  { key: 'site-visits', label: 'Site visit', short: 'Visit' },
  { key: 'data-collections', label: 'Data collection', short: 'Data' },
  { key: 'material-orders', label: 'Material order', short: 'Material' },
  { key: 'installations', label: 'Installation', short: 'Install' },
  { key: 'post-installations', label: 'Post installation', short: 'Post inst.' },
  { key: 'warranties', label: 'Warranty details', short: 'Warranty' },
];
const stageLabel = (k: string | null) => (k === null || k === 'not-started' ? 'Not started' : (STAGES.find((s) => s.key === k)?.label ?? k));

// One hue for the ordered stage bars (the app's chart blue); status colours only where they mean done / in progress / late.
const BAR = '#1f6feb';
const GOOD = '#0aac23';
const WARNING = '#d48806';
const CRITICAL = '#dc3c3d';

interface OrderRow {
  id: number;
  number: string;
  orderDate: string;
  status: string;
  customer: { name: string; city: string | null };
  states: Record<StageKey, StageState>;
  current: StageKey | null;
  done: number;
}

interface DashboardData {
  tiles: { inExecution: number; notStarted: number; overdue: number; materialsPending: number; installedThisMonth: number; warrantiesExpiring: number };
  pipeline: { stage: StageKey | 'not-started'; count: number }[];
  stages: { stage: StageKey; open: number; overdue: number }[];
  orders: OrderRow[];
  upcoming: {
    stage: StageKey;
    id: number;
    number: string;
    status: string;
    date: string;
    overdue: boolean;
    salesOrder: { id: number; number: string; customer: { name: string; city: string | null } };
    assignedTo: { id: number; name: string } | null;
  }[];
}

const Tile = ({ title, value, to, danger }: { title: string; value: number; to?: string; danger?: boolean }) => {
  const stat = (
    <Statistic
      title={title}
      value={value}
      valueStyle={danger && value > 0 ? { color: CRITICAL } : undefined}
      prefix={danger && value > 0 ? <WarningFilled aria-hidden /> : undefined}
    />
  );
  return (
    <Col xs={12} md={8} xl={4}>
      <Card size="small" hoverable={!!to}>
        {to ? <Link to={to}>{stat}</Link> : stat}
      </Card>
    </Col>
  );
};

/** One stage of one order: an icon plus a tooltip, so the state is never told by colour alone. */
function StageIcon({ state, label }: { state: StageState; label: string }) {
  const text = state === 'DONE' ? 'Done' : state === 'ACTIVE' ? 'In progress' : 'Not started';
  const icon =
    state === 'DONE' ? (
      <CheckCircleFilled style={{ color: GOOD, fontSize: 16 }} />
    ) : state === 'ACTIVE' ? (
      <ClockCircleOutlined style={{ color: WARNING, fontSize: 16 }} />
    ) : (
      <MinusOutlined style={{ color: '#bfbfbf', fontSize: 14 }} />
    );
  return (
    <Tooltip title={`${label}: ${text}`}>
      <span role="img" aria-label={`${label}: ${text}`}>
        {icon}
      </span>
    </Tooltip>
  );
}

export default function ExecutionDashboard() {
  const [stageFilter, setStageFilter] = useState<string | undefined>();
  const [q, setQ] = useState('');
  // the user's own calendar decides what "today" and "this month" are
  const params = { dayStart: dayjs().startOf('day').toISOString(), monthStart: dayjs().startOf('month').toISOString() };
  const { data, isLoading } = useQuery({
    queryKey: ['/execution/dashboard'],
    queryFn: async () => (await api.get<DashboardData>('/execution/dashboard', { params })).data,
  });

  const orders = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data?.orders ?? []).filter(
      (o) =>
        (!stageFilter || (o.current ?? 'not-started') === stageFilter) &&
        (!term || o.number.toLowerCase().includes(term) || o.customer.name.toLowerCase().includes(term)),
    );
  }, [data, stageFilter, q]);

  if (isLoading || !data) return <Spin />;
  const t = data.tiles;
  const chartData = data.pipeline.map((p) => ({ ...p, label: stageLabel(p.stage) }));

  return (
    <>
      <PageHeader title="Execution dashboard" sub="Sales orders from site visit to warranty" />
      <Row gutter={[12, 12]}>
        <Tile title="Orders in execution" value={t.inExecution} />
        <Tile title="Not started yet" value={t.notStarted} />
        <Tile title="Overdue tasks" value={t.overdue} danger />
        <Tile title="Material deliveries pending" value={t.materialsPending} to="/execution/material-orders" />
        <Tile title="Installations done this month" value={t.installedThisMonth} to="/execution/installations" />
        <Tile title="Warranties ending in 30 days" value={t.warrantiesExpiring} to="/execution/warranties" />
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={14}>
          <Card size="small" title="Where orders are now" extra={<Typography.Text type="secondary">Click a bar to list those orders</Typography.Text>}>
            {t.inExecution === 0 ? (
              <Empty description="No orders in execution" />
            ) : (
              <div style={{ height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 40 }} barCategoryGap={6}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} />
                    <YAxis type="category" dataKey="label" width={120} tickLine={false} />
                    <ChartTooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} formatter={(v: number) => [`${v} order${v === 1 ? '' : 's'}`, 'Current stage']} />
                    <Bar
                      dataKey="count"
                      name="Orders"
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      onClick={(d: any) => setStageFilter((f) => (f === d.stage ? undefined : d.stage))}
                    >
                      {chartData.map((d) => (
                        <Cell key={d.stage} fill={BAR} fillOpacity={stageFilter && stageFilter !== d.stage ? 0.35 : 1} />
                      ))}
                      <LabelList dataKey="count" position="right" formatter={(v: number) => (v ? v : '')} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <Typography.Text type="secondary">Each order counts once, at the furthest stage it has reached.</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title="Open work by stage">
            <Table
              size="small"
              rowKey="stage"
              pagination={false}
              dataSource={data.stages}
              columns={[
                { title: 'Stage', dataIndex: 'stage', render: (s: StageKey) => <Link to={`/execution/${s}`}>{stageLabel(s)}</Link> },
                { title: 'Open', dataIndex: 'open', align: 'right' },
                {
                  title: 'Overdue',
                  dataIndex: 'overdue',
                  align: 'right',
                  render: (v: number) =>
                    v > 0 ? (
                      <Tag color="red" icon={<WarningFilled />}>
                        {v} overdue
                      </Tag>
                    ) : (
                      0
                    ),
                },
              ]}
            />
            <Typography.Text type="secondary">Open means planned or under way. Overdue means its date has passed.</Typography.Text>
          </Card>
        </Col>
      </Row>

      <Card
        size="small"
        style={{ marginTop: 16 }}
        title="Order progress"
        extra={
          <Space wrap>
            <Select
              allowClear
              placeholder="Current stage"
              style={{ width: 170 }}
              value={stageFilter}
              onChange={setStageFilter}
              options={[{ value: 'not-started', label: 'Not started' }, ...STAGES.map((s) => ({ value: s.key, label: s.label }))]}
            />
            <Input.Search allowClear placeholder="Order or customer" style={{ width: 200 }} onSearch={setQ} onChange={(e) => !e.target.value && setQ('')} />
            {(stageFilter || q) && (
              <Button
                onClick={() => {
                  setStageFilter(undefined);
                  setQ('');
                }}
              >
                Clear
              </Button>
            )}
          </Space>
        }
      >
        <Table
          size="small"
          rowKey="id"
          dataSource={orders}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          locale={{ emptyText: <Empty description="No orders match" /> }}
          columns={[
            { title: 'Sales order', dataIndex: 'number', render: (v, o) => <Link to={`/orders/${o.id}`}>{v}</Link> },
            { title: 'Customer', key: 'customer', render: (_, o) => [o.customer.name, o.customer.city].filter(Boolean).join(', ') },
            {
              title: 'Ordered',
              dataIndex: 'orderDate',
              sorter: (a, b) => dayjs(a.orderDate).valueOf() - dayjs(b.orderDate).valueOf(),
              render: (v: string) => (
                <Tooltip title={`${dayjs().startOf('day').diff(dayjs(v).startOf('day'), 'day')} days ago`}>{date(v)}</Tooltip>
              ),
            },
            ...STAGES.map((s) => ({
              title: <Tooltip title={s.label}>{s.short}</Tooltip>,
              key: s.key,
              align: 'center' as const,
              render: (_: unknown, o: OrderRow) => (
                <Link to={`/execution/${s.key}?salesOrderId=${o.id}`}>
                  <StageIcon state={o.states[s.key]} label={s.label} />
                </Link>
              ),
            })),
            { title: 'Current stage', key: 'current', render: (_, o) => stageLabel(o.current) },
            {
              title: 'Progress',
              key: 'progress',
              sorter: (a, b) => a.done - b.done,
              render: (_, o) => (
                <Space size={6}>
                  <Progress steps={6} size="small" percent={(o.done / 6) * 100} showInfo={false} strokeColor={GOOD} />
                  <Typography.Text type="secondary">{o.done}/6 done</Typography.Text>
                </Space>
              ),
            },
            { title: 'Order status', dataIndex: 'status', render: (v: string) => <StatusTag value={v} /> },
          ]}
        />
      </Card>

      <Card size="small" style={{ marginTop: 16 }} title="Overdue and coming up in the next 14 days">
        <Table
          size="small"
          rowKey={(r) => `${r.stage}-${r.id}`}
          dataSource={data.upcoming}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 15, hideOnSinglePage: true }}
          locale={{ emptyText: <Empty description="Nothing scheduled" /> }}
          columns={[
            {
              title: 'Date',
              dataIndex: 'date',
              render: (v: string, r) =>
                r.overdue ? (
                  <Space size={4}>
                    <Typography.Text type="danger">{date(v)}</Typography.Text>
                    <Tag color="red" icon={<WarningFilled />}>
                      Overdue
                    </Tag>
                  </Space>
                ) : dayjs(v).isSame(dayjs(), 'day') ? (
                  <Space size={4}>
                    {date(v)}
                    <Tag color="blue">Today</Tag>
                  </Space>
                ) : (
                  date(v)
                ),
            },
            { title: 'Stage', dataIndex: 'stage', render: (s: StageKey) => stageLabel(s) + (s === 'material-orders' ? ' (delivery)' : '') },
            {
              title: 'Number',
              dataIndex: 'number',
              render: (v: string, r) => <Link to={`/execution/${r.stage}?salesOrderId=${r.salesOrder.id}`}>{v}</Link>,
            },
            { title: 'Sales order', key: 'order', render: (_, r) => <Link to={`/orders/${r.salesOrder.id}`}>{r.salesOrder.number}</Link> },
            { title: 'Customer', key: 'customer', render: (_, r) => [r.salesOrder.customer.name, r.salesOrder.customer.city].filter(Boolean).join(', ') },
            { title: 'Assigned to', key: 'assignedTo', render: (_, r) => r.assignedTo?.name ?? <Typography.Text type="secondary">Unassigned</Typography.Text> },
            { title: 'Status', dataIndex: 'status', render: (v: string) => <StatusTag value={v} /> },
          ]}
        />
      </Card>
    </>
  );
}
