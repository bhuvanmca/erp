import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, App, Button, Input, Modal, Select, Space, Table, Tag, Typography } from 'antd';
import { DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { StatusTag } from '../../components/common';
import { inr } from '../../lib/format';
import { label } from '../../lib/labels';

interface Row {
  type: 'lead' | 'quotation' | 'order' | 'customer';
  id: number;
  number: string;
  title: string;
  status: string | null;
  statuses: string[];
  amount?: string;
  blockers: string[];
}

const TYPE_LABEL: Record<Row['type'], string> = { lead: 'Lead', quotation: 'Quotation', order: 'Sales order', customer: 'Customer' };
const LINK: Partial<Record<Row['type'], string>> = { lead: '/leads', quotation: '/quotations', order: '/orders' };

type Pending = { row: Row; kind: 'delete' } | { row: Row; kind: 'status'; status?: string };

/** Find a lead, quotation, sales order or customer, then change its status or delete it. */
export default function FixRecords() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [typed, setTyped] = useState('');

  const results = useQuery({
    queryKey: ['/admin/records', q],
    queryFn: async () => (await api.get<Row[]>('/admin/records', { params: { q } })).data,
    enabled: q.length >= 2,
  });

  const run = useMutation({
    mutationFn: async (p: Pending) =>
      p.kind === 'delete'
        ? api.delete(`/admin/records/${p.row.type}/${p.row.id}`)
        : api.post(`/admin/records/${p.row.type}/${p.row.id}/status`, { status: p.status }),
    onSuccess: (_, p) => {
      message.success(p.kind === 'delete' ? `${TYPE_LABEL[p.row.type]} ${p.row.number} deleted` : `${TYPE_LABEL[p.row.type]} ${p.row.number} updated`);
      setPending(null);
      qc.invalidateQueries();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const open = (p: Pending) => {
    setTyped('');
    setPending(p);
  };
  const ready = pending && typed.trim() === pending.row.number && (pending.kind === 'delete' || (pending.status && pending.status !== pending.row.status));

  return (
    <>
      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 12 }}
        message="Changes here skip the normal workflow and cannot be undone from the app."
        description="Every change is written to the Activity log with a copy of the record as it was. Take a backup first if you are unsure."
      />
      <Input.Search
        allowClear
        enterButton="Find"
        placeholder="Document number, customer name or phone"
        style={{ maxWidth: 420, marginBottom: 12 }}
        onSearch={(v) => setQ(v.trim())}
      />
      <Table
        rowKey={(r) => `${r.type}-${r.id}`}
        size="small"
        loading={results.isFetching}
        dataSource={q.length >= 2 ? results.data : []}
        locale={{ emptyText: q.length >= 2 ? 'Nothing found' : 'Search for a record to fix' }}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Type', dataIndex: 'type', render: (t: Row['type']) => <Tag>{TYPE_LABEL[t]}</Tag> },
          { title: 'Number / phone', render: (_, r) => (LINK[r.type] ? <Link to={`${LINK[r.type]}/${r.id}`}>{r.number}</Link> : r.number) },
          { title: 'Name', dataIndex: 'title' },
          { title: 'Status', dataIndex: 'status', render: (v) => (v ? <StatusTag value={v} /> : '') },
          { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v) => (v != null ? inr(v) : '') },
          {
            title: 'Depends on it',
            render: (_, r) => (r.blockers.length ? <Typography.Text type="secondary">{r.blockers.join(', ')}</Typography.Text> : ''),
          },
          {
            title: '',
            render: (_, r) => (
              <Space>
                {r.statuses.length > 0 && (
                  <Button size="small" icon={<EditOutlined />} onClick={() => open({ row: r, kind: 'status', status: r.status ?? undefined })}>
                    Status
                  </Button>
                )}
                <Button size="small" danger icon={<DeleteOutlined />} disabled={r.blockers.length > 0} title={r.blockers.length ? `Cannot delete: ${r.blockers.join(', ')}` : undefined} onClick={() => open({ row: r, kind: 'delete' })}>
                  Delete
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={!!pending}
        title={pending && `${pending.kind === 'delete' ? 'Delete' : 'Change status of'} ${TYPE_LABEL[pending.row.type].toLowerCase()} ${pending.row.number}`}
        okText={pending?.kind === 'delete' ? 'Delete' : 'Change status'}
        okButtonProps={{ danger: pending?.kind === 'delete', disabled: !ready }}
        confirmLoading={run.isPending}
        onOk={() => pending && run.mutate(pending)}
        onCancel={() => setPending(null)}
        destroyOnClose
      >
        {pending?.kind === 'status' && (
          <Space direction="vertical" style={{ width: '100%', marginBottom: 12 }}>
            New status
            <Select
              style={{ width: '100%' }}
              value={pending.status}
              onChange={(status) => setPending({ ...pending, status })}
              options={pending.row.statuses.map((s) => ({ value: s, label: label(s) }))}
            />
          </Space>
        )}
        {pending?.kind === 'delete' && (
          <Typography.Paragraph>
            This permanently deletes the {TYPE_LABEL[pending.row.type].toLowerCase()} and everything stored under it (items, follow-ups, execution stages).
          </Typography.Paragraph>
        )}
        {pending && (
          <>
            Type <Typography.Text code>{pending.row.number}</Typography.Text> to confirm
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} style={{ marginTop: 6 }} />
          </>
        )}
      </Modal>
    </>
  );
}
