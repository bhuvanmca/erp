import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Checkbox, Col, Form, Input, List, Modal, Popconfirm, Row, Space, Table, Tag, Typography } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { PageHeader } from '../../components/common';

interface Catalog {
  module: string;
  label: string;
  actions: { key: string; label: string }[];
}

export default function Roles({ embedded = false }: { embedded?: boolean }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const roles = useQuery({ queryKey: ['roles'], queryFn: async () => (await api.get('/roles')).data as any[] });
  const catalog = useQuery({ queryKey: ['roles', 'catalog'], queryFn: async () => (await api.get('/roles/catalog')).data as Catalog[] });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [perms, setPerms] = useState<string[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  const [form] = Form.useForm();

  const selected = roles.data?.find((r) => r.id === selectedId) ?? roles.data?.[0];
  const isAdmin = selected?.permissions.includes('*');
  useEffect(() => {
    if (selected) setPerms(selected.permissions);
  }, [selected?.id, roles.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: async () => api.put(`/roles/${selected.id}`, { name: selected.name, description: selected.description, permissions: perms }),
    onSuccess: () => {
      message.success('Permissions saved. Users get them within 15 minutes or on next sign-in.');
      qc.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });
  const create = useMutation({
    mutationFn: async (v: any) => (await api.post('/roles', { ...v, permissions: ['dashboard:read'] })).data,
    onSuccess: (r) => {
      setNewOpen(false);
      setSelectedId(r.id);
      qc.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => api.delete(`/roles/${id}`),
    onSuccess: () => {
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const toggle = (key: string, on: boolean) => setPerms((p) => (on ? [...new Set([...p, key])] : p.filter((x) => x !== key)));

  return (
    <>
      <PageHeader
        title={embedded ? undefined : 'Roles & permissions'}
        extra={
          <Button icon={<PlusOutlined />} onClick={() => { form.resetFields(); setNewOpen(true); }}>
            New role
          </Button>
        }
      />
      <Row gutter={16}>
        <Col xs={24} md={7}>
          <Card size="small" title="Roles">
            <List
              loading={roles.isLoading}
              dataSource={roles.data ?? []}
              renderItem={(r: any) => (
                <List.Item
                  onClick={() => setSelectedId(r.id)}
                  style={{ cursor: 'pointer', background: r.id === selected?.id ? '#e6f0ff' : undefined, paddingInline: 8 }}
                  actions={[<Tag key="n">{r.userCount} users</Tag>]}
                >
                  <List.Item.Meta title={r.name} description={r.description} />
                </List.Item>
              )}
            />
          </Card>
        </Col>
        <Col xs={24} md={17}>
          {selected && (
            <Card
              size="small"
              title={selected.name}
              extra={
                <Space>
                  {!selected.isSystem && (
                    <Popconfirm title="Delete this role?" onConfirm={() => remove.mutate(selected.id)}>
                      <Button danger icon={<DeleteOutlined />}>Delete</Button>
                    </Popconfirm>
                  )}
                  {!isAdmin && (
                    <Button type="primary" loading={save.isPending} onClick={() => save.mutate()}>
                      Save permissions
                    </Button>
                  )}
                </Space>
              }
            >
              {isAdmin ? (
                <Alert type="info" showIcon message="The Admin role always has full access." />
              ) : (
                <Table
                  size="small"
                  pagination={false}
                  rowKey="module"
                  dataSource={catalog.data ?? []}
                  columns={[
                    { title: 'Module', dataIndex: 'label', width: 200, render: (t) => <Typography.Text strong>{t}</Typography.Text> },
                    {
                      title: 'Allowed actions',
                      render: (_, m: Catalog) => (
                        <Space wrap>
                          {m.actions.map((a) => (
                            <Checkbox key={a.key} checked={perms.includes(a.key)} onChange={(e) => toggle(a.key, e.target.checked)}>
                              {a.label}
                            </Checkbox>
                          ))}
                        </Space>
                      ),
                    },
                  ]}
                />
              )}
            </Card>
          )}
        </Col>
      </Row>
      <Modal title="New role" open={newOpen} onCancel={() => setNewOpen(false)} onOk={() => form.submit()} confirmLoading={create.isPending}>
        <Form form={form} layout="vertical" onFinish={(v) => create.mutate(v)}>
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
