import { useState } from 'react';
import { Card, List, Progress, Space, Spin, Tag, Typography } from 'antd';
import { CameraOutlined, CheckCircleFilled, MinusCircleOutlined, RightOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { date } from '../../lib/format';
import { StagePanel, type Stage } from './StagePanel';

/** The Execution checklist for one sales order: progress, then each stage; click a stage for its details. */
export default function ExecutionCard({ orderId }: { orderId: number }) {
  const { can } = useAuth();
  const allowed = can('execution:read', 'execution:write');
  const [open, setOpen] = useState<Stage | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['/execution', 'order', orderId],
    queryFn: async () => (await api.get(`/execution/orders/${orderId}`)).data,
    enabled: allowed,
  });
  if (!allowed) return null;
  const p = data?.progress;

  return (
    <Card
      size="small"
      title="Execution"
      style={{ marginTop: 16 }}
      extra={p && <Progress percent={p.total ? Math.round((p.done / p.total) * 100) : 0} size="small" style={{ width: 180, margin: 0 }} format={() => `${p.done}/${p.total}`} strokeColor={p.currentStageId === null ? '#0aac23' : undefined} />}
    >
      {isLoading || !data ? (
        <Spin />
      ) : (
        <List
          size="small"
          dataSource={data.stages as Stage[]}
          renderItem={(s) => {
            const step = data.steps.find((x: any) => x.stageId === s.id);
            const done = !!step?.doneAt;
            return (
              <List.Item onClick={() => setOpen(s)} style={{ cursor: 'pointer' }} extra={<RightOutlined style={{ color: '#c2c2c2' }} />}>
                <Space>
                  {done ? <CheckCircleFilled style={{ color: '#0aac23' }} /> : <MinusCircleOutlined style={{ color: '#c2c2c2' }} />}
                  <span style={{ minWidth: 150, display: 'inline-block' }}>{s.name}</span>
                  {done ? (
                    <Typography.Text type="secondary">
                      {date(step.doneAt)}
                      {step.doneBy ? ` · ${step.doneBy.name}` : ''}
                    </Typography.Text>
                  ) : s.id === p.currentStageId ? (
                    <Tag color="blue">Next</Tag>
                  ) : null}
                  {step?.photos?.length > 0 && (
                    <Typography.Text type="secondary">
                      <CameraOutlined /> {step.photos.length}
                    </Typography.Text>
                  )}
                  {step?.note && <Typography.Text type="secondary" ellipsis style={{ maxWidth: 260 }}>{step.note}</Typography.Text>}
                </Space>
              </List.Item>
            );
          }}
        />
      )}
      {open && <StagePanel orderId={orderId} stage={open} editable={can('execution:write')} onClose={() => setOpen(null)} />}
    </Card>
  );
}
