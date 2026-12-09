import { useState, type ReactNode } from 'react';
import { App, Button, Form, Input, Modal, Select, Space, Switch, Table, Tag } from 'antd';
import { EditOutlined, KeyOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/common';
import { dateTime } from '../../lib/format';

interface Props {
  /** Hides the page title when shown inside the Super admin portal. */
  embedded?: boolean;
  /** Extra columns (before the actions), e.g. two-step status in the portal. */
  extraColumns?: { title: string; render: (row: any) => ReactNode }[];
  /** Extra buttons on each row, e.g. View as / Sign out everywhere in the portal. */
  extraActions?: (row: any) => ReactNode;
}

/** Users list and editor. The Super admin portal adds security columns and actions. */
export default function Users({ embedded = false, extraColumns = [], extraActions }: Props) {
  const { can, user: me } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const [pwForm] = Form.useForm();
  const [editing, setEditing] = useState<any | null>(null);
  const [open, setOpen] = useState(false);
  const [pwUser, setPwUser] = useState<any | null>(null);
  const canWrite = can('users:write');

  const users = useQuery({ queryKey: ['users'], queryFn: async () => (await api.get('/users')).data as any[] });
  const roles = useQuery({ queryKey: ['roles'], queryFn: async () => (await api.get('/roles')).data as any[] });

  const save = useMutation({
    mutationFn: async (v: any) => (editing ? api.put(`/users/${editing.id}`, v) : api.post('/users', v)),
    onSuccess: () => {
      message.success('Saved');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const resetPw = useMutation({
    mutationFn: async (v: any) => api.post(`/users/${pwUser.id}/reset-password`, v),
    onSuccess: () => {
      message.success('Password reset; the user is signed out everywhere');
      setPwUser(null);
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader
        title={embedded ? undefined : 'Users'}
        extra={
          canWrite && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditing(null);
                form.resetFields();
                form.setFieldsValue({ active: true });
                setOpen(true);
              }}
            >
              Add user
            </Button>
          )
        }
      />
      <Table
        rowKey="id"
        loading={users.isFetching}
        dataSource={users.data}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Name', dataIndex: 'name' },
          { title: 'Email', dataIndex: 'email' },
          { title: 'Phone', dataIndex: 'phone' },
          { title: 'Role', render: (_, r) => <Tag color="blue">{r.role?.name}</Tag> },
          { title: 'Status', render: (_, r) => (r.active ? <Tag color="green">Active</Tag> : <Tag>Disabled</Tag>) },
          { title: 'Last login', render: (_, r) => dateTime(r.lastLoginAt) || '—' },
          ...extraColumns.map((c) => ({ title: c.title, render: (_: unknown, r: any) => c.render(r) })),
          ...(canWrite
            ? [
                {
                  title: '',
                  render: (_: unknown, r: any) => (
                    <Space>
                      <Button
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => {
                          setEditing(r);
                          form.setFieldsValue(r);
                          setOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="small"
                        icon={<KeyOutlined />}
                        onClick={() => {
                          pwForm.resetFields();
                          setPwUser(r);
                        }}
                      >
                        Reset password
                      </Button>
                      {extraActions?.(r)}
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
      <Modal title={editing ? 'Edit user' : 'Add user'} open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} confirmLoading={save.isPending} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="email" label="Email (used to sign in)" rules={[{ required: true, type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="Phone">
            <Input />
          </Form.Item>
          <Form.Item name="roleId" label="Role" rules={[{ required: true }]}>
            <Select
              disabled={editing?.id === me?.id}
              options={(roles.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
            />
          </Form.Item>
          {!editing && (
            <Form.Item name="password" label="Initial password" rules={[{ required: true, min: 8, message: 'At least 8 characters' }]}>
              <Input.Password autoComplete="new-password" />
            </Form.Item>
          )}
          <Form.Item name="active" label="Active" valuePropName="checked">
            <Switch disabled={editing?.id === me?.id} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal title={`Reset password: ${pwUser?.name ?? ''}`} open={!!pwUser} onCancel={() => setPwUser(null)} onOk={() => pwForm.submit()} confirmLoading={resetPw.isPending} destroyOnClose>
        <Form form={pwForm} layout="vertical" onFinish={(v) => resetPw.mutate(v)}>
          <Form.Item name="password" label="New password" rules={[{ required: true, min: 8, message: 'At least 8 characters' }]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
