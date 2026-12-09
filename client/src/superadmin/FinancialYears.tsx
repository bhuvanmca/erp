import { useState } from 'react';
import { Alert, App, Button, Card, InputNumber, List, Popconfirm, Space, Tag, Typography } from 'antd';
import { CalendarOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PageHeader } from '../components/common';
import { fyText } from '../lib/viewFilter';

const currentFy = () => {
  const d = new Date();
  return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
};

/** The financial years offered in the header Year filter. */
export default function FinancialYears() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { settings } = useAuth();
  const saved = (settings?.financialYears as number[] | undefined) ?? [];
  const usingDefault = saved.length === 0;
  const years = usingDefault ? Array.from({ length: 6 }, (_, i) => currentFy() - i) : [...saved].sort((a, b) => b - a);
  const [add, setAdd] = useState<number | null>(currentFy() + 1);

  const save = useMutation({
    mutationFn: async (list: number[]) => (await api.put('/admin/financial-years', { years: list })).data,
    onSuccess: () => {
      message.success('Saved');
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="Financial years" sub="The years people can pick in the Year filter at the top of the ERP. Years run April to March." />
      <Card size="small" style={{ maxWidth: 560 }}>
        {usingDefault && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message="Showing the default list: this year and the five before it."
            description="Adding or removing a year saves your own list instead."
          />
        )}
        <List
          dataSource={years}
          renderItem={(y) => (
            <List.Item
              actions={[
                <Popconfirm
                  key="remove"
                  title={`Remove ${fyText(y)} from the Year filter?`}
                  description="Only the choice is removed; no data is deleted."
                  okText="Remove"
                  disabled={years.length <= 1}
                  onConfirm={() => save.mutate(years.filter((x) => x !== y))}
                >
                  <Button size="small" danger icon={<DeleteOutlined />} disabled={years.length <= 1}>
                    Remove
                  </Button>
                </Popconfirm>,
              ]}
            >
              <Space>
                <CalendarOutlined style={{ color: '#6d4aff' }} />
                <Typography.Text strong>{fyText(y)}</Typography.Text>
                <Typography.Text type="secondary">
                  1 Apr {y} – 31 Mar {y + 1}
                </Typography.Text>
                {y === currentFy() && <Tag color="purple">Current</Tag>}
              </Space>
            </List.Item>
          )}
        />
        <Space style={{ marginTop: 12 }} wrap>
          <span>Add year starting April</span>
          <InputNumber min={2000} max={2100} value={add} onChange={setAdd} style={{ width: 110 }} />
          <Button
            type="primary"
            icon={<PlusOutlined />}
            disabled={!add || years.includes(add)}
            loading={save.isPending}
            onClick={() => add && save.mutate([...years, add])}
          >
            Add {add ? fyText(add) : ''}
          </Button>
        </Space>
        {usingDefault ? null : (
          <div style={{ marginTop: 12 }}>
            <Button type="link" style={{ padding: 0 }} onClick={() => save.mutate([])}>
              Go back to the default list
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}
