import { useState, type ReactNode } from 'react';
import { App, Button, Form, Input, Modal, Popconfirm, Space, Table, type FormInstance } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, type Paged } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PageHeader } from './common';

export interface CrudPageProps {
  title: string;
  endpoint: string;
  /** permission prefix, e.g. "products" → products:read / products:write */
  perm: string;
  columns: ColumnsType<any>;
  /** Form.Item elements for the add/edit modal */
  fields: (ctx: { editing: any | null; form: FormInstance }) => ReactNode;
  /** Prisma Decimal columns arrive as strings; list them to edit them as numbers. */
  numberFields?: string[];
  defaults?: Record<string, unknown>;
  /** maps a row to form values when editing (after numberFields conversion) */
  toForm?: (row: any) => any;
  toPayload?: (values: any, editing: any | null) => any;
  /** runs after a successful save, e.g. to store add-on data */
  afterSave?: (saved: any, values: any) => Promise<void>;
  /** extra filter controls; receives and updates the query params */
  filters?: (params: Record<string, any>, set: (p: Record<string, any>) => void) => ReactNode;
  modalWidth?: number;
  /** extra header buttons, shown before Add to users who can edit */
  actions?: ReactNode;
}

export default function CrudPage(p: CrudPageProps) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [q, setQ] = useState('');
  const [extra, setExtra] = useState<Record<string, any>>({});
  const [editing, setEditing] = useState<any | null>(null);
  const [open, setOpen] = useState(false);
  const canWrite = can(`${p.perm}:write`);

  const list = useQuery({
    queryKey: [p.endpoint, { page, pageSize, q, ...extra }],
    queryFn: async () => (await api.get<Paged<any>>(p.endpoint, { params: { page, pageSize, q, ...extra } })).data,
    placeholderData: (prev) => prev,
  });

  const save = useMutation({
    mutationFn: async (values: any) => {
      const body = p.toPayload ? p.toPayload(values, editing) : values;
      const r = editing ? await api.put(`${p.endpoint}/${editing.id}`, body) : await api.post(p.endpoint, body);
      if (p.afterSave) await p.afterSave(r.data, values);
      return r.data;
    },
    onSuccess: () => {
      message.success('Saved');
      setOpen(false);
      qc.invalidateQueries({ queryKey: [p.endpoint] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: async (id: number) => (await api.delete(`${p.endpoint}/${id}`)).data,
    onSuccess: (r) => {
      message.success(r.deactivated ? 'In use elsewhere, so it was marked inactive instead' : 'Deleted');
      qc.invalidateQueries({ queryKey: [p.endpoint] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const noun = p.title.replace(/s$/, '').toLowerCase();
  const deleteTitle = `Delete this ${noun}?`;
  const deleteHint = 'If it is used anywhere, it is marked inactive instead.';

  const openForm = (row: any | null) => {
    setEditing(row);
    form.resetFields();
    if (row) {
      const values = { ...row };
      for (const f of p.numberFields ?? []) if (values[f] != null) values[f] = Number(values[f]);
      form.setFieldsValue(p.toForm ? p.toForm(values) : values);
    } else form.setFieldsValue(p.defaults ?? {});
    setOpen(true);
  };

  const columns: ColumnsType<any> = [
    ...p.columns,
    ...(canWrite
      ? [
          {
            title: '',
            key: 'actions',
            fixed: 'right' as const, // stays in view when the table scrolls sideways
            render: (_: unknown, row: any) => (
              <Space size={4}>
                <Button size="small" icon={<EditOutlined />} onClick={() => openForm(row)}>
                  Edit
                </Button>
                <Popconfirm title={deleteTitle} description={deleteHint} okText="Delete" okButtonProps={{ danger: true }} onConfirm={() => remove.mutate(row.id)}>
                  <Button size="small" danger icon={<DeleteOutlined />}>
                    Delete
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title={p.title}
        extra={
          <>
            {p.filters?.(extra, (v) => {
              setPage(1);
              setExtra((e) => ({ ...e, ...v }));
            })}
            <Input.Search
              allowClear
              placeholder="Search"
              onSearch={(v) => {
                setPage(1);
                setQ(v);
              }}
              style={{ width: 220 }}
            />
            {canWrite && p.actions}
            {canWrite && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm(null)}>
                Add
              </Button>
            )}
          </>
        }
      />
      <Table
        rowKey="id"
        size="middle"
        loading={list.isFetching}
        dataSource={list.data?.data}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: page,
          pageSize,
          total: list.data?.total,
          showSizeChanger: true,
          onChange: (pg, ps) => {
            setPage(pg);
            setPageSize(ps);
          },
        }}
      />
      <Modal
        title={`${editing ? 'Edit' : 'Add'} ${noun}`}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        okText="Save"
        confirmLoading={save.isPending}
        footer={(buttons) => (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>
              {editing && (
                <Popconfirm
                  title={deleteTitle}
                  description={deleteHint}
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => remove.mutate(editing.id, { onSuccess: () => setOpen(false) })}
                >
                  <Button danger icon={<DeleteOutlined />} loading={remove.isPending}>
                    Delete
                  </Button>
                </Popconfirm>
              )}
            </span>
            <Space>{buttons}</Space>
          </div>
        )}
        width={p.modalWidth ?? 640}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)} requiredMark="optional">
          {p.fields({ editing, form })}
        </Form>
      </Modal>
    </>
  );
}
