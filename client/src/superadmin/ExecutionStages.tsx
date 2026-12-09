import { useState } from 'react';
import { Alert, App, Button, Card, Form, Input, Modal, Popconfirm, Space, Table, Tag, Typography } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, PlusOutlined, UndoOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { PageHeader } from '../components/common';

interface StageRow {
  id: number;
  name: string;
  active: boolean;
  sortOrder: number;
  records: number;
}

/** Add, rename, reorder and remove the stages shown on the Execution page. */
export default function ExecutionStages() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const [editing, setEditing] = useState<StageRow | 'new' | null>(null);
  const list = useQuery({ queryKey: ['/admin/execution-stages'], queryFn: async () => (await api.get('/admin/execution-stages')).data as StageRow[] });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['/admin/execution-stages'] });
    qc.invalidateQueries({ queryKey: ['/execution'] });
  };
  const fail = (e: unknown) => message.error(errorMessage(e));

  const save = useMutation({
    mutationFn: async ({ name }: { name: string }) =>
      editing === 'new' ? api.post('/admin/execution-stages', { name }) : api.put(`/admin/execution-stages/${(editing as StageRow).id}`, { name }),
    onSuccess: () => {
      message.success('Saved');
      setEditing(null);
      refresh();
    },
    onError: fail,
  });
  const move = useMutation({ mutationFn: async (v: { id: number; direction: 'up' | 'down' }) => api.post(`/admin/execution-stages/${v.id}/move`, { direction: v.direction }), onSuccess: refresh, onError: fail });
  const restore = useMutation({ mutationFn: async (id: number) => api.put(`/admin/execution-stages/${id}`, { active: true }), onSuccess: refresh, onError: fail });
  const remove = useMutation({
    mutationFn: async (s: StageRow) => (await api.delete(`/admin/execution-stages/${s.id}`)).data,
    onSuccess: (r, s) => {
      message.success(r.hidden ? `${s.name} is hidden; its ${r.records} record(s) are kept` : `${s.name} deleted`);
      refresh();
    },
    onError: fail,
  });

  const rows = list.data ?? [];
  const activeCount = rows.filter((r) => r.active).length;

  return (
    <>
      <PageHeader
        title="Execution stages"
        sub="The steps every sales order goes through after the sale, in order."
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setEditing('new');
            }}
          >
            Add stage
          </Button>
        }
      />
      <Card size="small">
        <Table
          rowKey="id"
          size="middle"
          pagination={false}
          loading={list.isLoading}
          dataSource={rows}
          rowClassName={(r) => (r.active ? '' : 'ant-table-row-disabled')}
          columns={[
            { title: '#', width: 50, render: (_, r) => (r.active ? rows.filter((x) => x.active).indexOf(r) + 1 : '') },
            {
              title: 'Stage',
              render: (_, r) => (
                <Space>
                  <Typography.Text type={r.active ? undefined : 'secondary'} delete={!r.active}>
                    {r.name}
                  </Typography.Text>
                  {!r.active && <Tag>Hidden</Tag>}
                </Space>
              ),
            },
            { title: 'Records', dataIndex: 'records', align: 'right', render: (v) => v || '—' },
            {
              title: '',
              align: 'right',
              render: (_, r, i) => (
                <Space>
                  <Button size="small" icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move.mutate({ id: r.id, direction: 'up' })} aria-label="Move up" />
                  <Button size="small" icon={<ArrowDownOutlined />} disabled={i === rows.length - 1} onClick={() => move.mutate({ id: r.id, direction: 'down' })} aria-label="Move down" />
                  <Button
                    size="small"
                    icon={<EditOutlined />}
                    onClick={() => {
                      form.setFieldsValue({ name: r.name });
                      setEditing(r);
                    }}
                  >
                    Rename
                  </Button>
                  {r.active ? (
                    <Popconfirm
                      title={`Remove ${r.name}?`}
                      description={r.records ? `It has ${r.records} record(s), so it will be hidden and its history kept. You can bring it back.` : 'Nobody has used it, so it will be deleted.'}
                      okText="Remove"
                      okButtonProps={{ danger: true }}
                      disabled={activeCount <= 1}
                      onConfirm={() => remove.mutate(r)}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />} disabled={activeCount <= 1}>
                        Remove
                      </Button>
                    </Popconfirm>
                  ) : (
                    <Button size="small" icon={<UndoOutlined />} onClick={() => restore.mutate(r.id)}>
                      Bring back
                    </Button>
                  )}
                </Space>
              ),
            },
          ]}
        />
        <Alert
          style={{ marginTop: 12 }}
          type="info"
          showIcon
          message="Changes show on the Execution page straight away. Renaming keeps every order's records; a stage that has records is hidden rather than deleted."
        />
      </Card>
      <Modal
        title={editing === 'new' ? 'Add stage' : 'Rename stage'}
        open={!!editing}
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
        okText="Save"
        confirmLoading={save.isPending}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
          <Form.Item name="name" label="Stage name" rules={[{ required: true, min: 2, max: 60 }]}>
            <Input placeholder="e.g. Net meter application" autoFocus />
          </Form.Item>
          {editing === 'new' && <Typography.Text type="secondary">New stages go at the end; move them with the arrows.</Typography.Text>}
        </Form>
      </Modal>
    </>
  );
}
