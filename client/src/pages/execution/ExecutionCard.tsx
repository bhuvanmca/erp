import { Card, Space, Spin } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { STAGES, StageCheckbox, type StageMap } from './StageCheckbox';

/** The Execution checklist for one sales order. */
export default function ExecutionCard({ orderId }: { orderId: number }) {
  const { can } = useAuth();
  const allowed = can('execution:read', 'execution:write');
  const { data, isLoading } = useQuery({
    queryKey: ['/execution', 'order', orderId],
    queryFn: async () => (await api.get<StageMap>(`/execution/orders/${orderId}`)).data,
    enabled: allowed,
  });
  if (!allowed) return null;

  return (
    <Card size="small" title="Execution" style={{ marginTop: 16 }}>
      {isLoading ? (
        <Spin />
      ) : (
        <Space wrap size="large">
          {STAGES.map(({ stage, label }) => (
            <Space key={stage} size={6}>
              <StageCheckbox orderId={orderId} stage={stage} doneAt={data?.[stage]} editable={can('execution:write')} />
              {label}
            </Space>
          ))}
        </Space>
      )}
    </Card>
  );
}
