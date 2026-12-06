import { Link } from 'react-router-dom';
import { Card, Table, Tag } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { StatusTag } from '../../components/common';
import { date } from '../../lib/format';

type Summary = Record<string, { count: number; latest: Record<string, any> | null }>;

const STAGES: { stage: string; label: string; dateField: string }[] = [
  { stage: 'site-visits', label: 'Site visit', dateField: 'visitDate' },
  { stage: 'data-collections', label: 'Data collection', dateField: 'collectedDate' },
  { stage: 'material-orders', label: 'Material order', dateField: 'orderDate' },
  { stage: 'installations', label: 'Installation', dateField: 'startDate' },
  { stage: 'post-installations', label: 'Post installation', dateField: 'inspectionDate' },
  { stage: 'warranties', label: 'Warranty details', dateField: 'endDate' },
];

/** The order's progress through the six Execution stages, with links to each stage's records. */
export default function ExecutionCard({ orderId }: { orderId: number }) {
  const { can } = useAuth();
  const allowed = can('execution:read', 'execution:write');
  const { data, isLoading } = useQuery({
    queryKey: ['/execution', 'summary', orderId],
    queryFn: async () => (await api.get<Summary>(`/execution/orders/${orderId}/summary`)).data,
    enabled: allowed,
  });
  if (!allowed) return null;

  return (
    <Card size="small" title="Execution" style={{ marginTop: 16 }}>
      <Table
        size="small"
        rowKey="stage"
        pagination={false}
        loading={isLoading}
        dataSource={STAGES}
        columns={[
          { title: 'Stage', dataIndex: 'label' },
          { title: 'Records', key: 'count', align: 'right', render: (_, s) => data?.[s.stage]?.count ?? '' },
          { title: 'Latest', key: 'number', render: (_, s) => data?.[s.stage]?.latest?.number ?? '' },
          {
            title: 'Date',
            key: 'date',
            render: (_, s) => {
              const v = data?.[s.stage]?.latest?.[s.dateField];
              return v ? (s.stage === 'warranties' ? `Ends ${date(v)}` : date(v)) : '';
            },
          },
          {
            title: 'Status',
            key: 'status',
            render: (_, s) => {
              const latest = data?.[s.stage]?.latest;
              if (!latest) return <Tag>Not started</Tag>;
              if (s.stage === 'warranties')
                return dayjs(latest.endDate).isBefore(dayjs(), 'day') ? <Tag color="red">Expired</Tag> : <Tag color="green">Active</Tag>;
              return <StatusTag value={latest.status} />;
            },
          },
          {
            title: '',
            key: 'open',
            render: (_, s) => <Link to={`/execution/${s.stage}?salesOrderId=${orderId}`}>{data?.[s.stage]?.count ? 'View' : 'Add'}</Link>,
          },
        ]}
      />
    </Card>
  );
}
