import { Link } from 'react-router-dom';
import { Card, Table, Tag } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { date } from '../../lib/format';

type Summary = Record<string, { count: number; latest: { id: number; number: string; createdAt: string } | null }>;

const STAGES: { stage: string; label: string }[] = [
  { stage: 'site-visits', label: 'Site visit' },
  { stage: 'data-collections', label: 'Data collection' },
  { stage: 'material-orders', label: 'Material order' },
  { stage: 'installations', label: 'Installation' },
  { stage: 'post-installations', label: 'Post installation' },
  { stage: 'warranties', label: 'Warranty details' },
];

/** How many records each Execution stage has for this order, with links to the stage pages. */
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
          { title: 'Stage', dataIndex: 'label', render: (v, s) => <Link to={`/execution/${s.stage}`}>{v}</Link> },
          {
            title: 'Records',
            key: 'count',
            render: (_, s) => {
              const n = data?.[s.stage]?.count;
              return n == null ? '' : n ? n : <Tag>None yet</Tag>;
            },
          },
          { title: 'Latest', key: 'number', render: (_, s) => data?.[s.stage]?.latest?.number ?? '' },
          { title: 'Added', key: 'date', render: (_, s) => date(data?.[s.stage]?.latest?.createdAt) },
        ]}
      />
    </Card>
  );
}
