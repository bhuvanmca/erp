import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { App, Button, Input, Popconfirm, Table, Typography } from 'antd';
import { UndoOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, type Paged } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag } from '../../components/common';
import { date, inr, phone } from '../../lib/format';
import { useFilterPageReset, useViewFilter } from '../../lib/viewFilter';

/** Leads the customer walked away from (marked lost, or their quotation was rejected). */
export default function Archive() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const vf = useViewFilter();
  useFilterPageReset(setPage);
  const [q, setQ] = useState('');

  const list = useQuery({
    queryKey: ['/leads', 'archive', { page, q, ...vf.params }],
    queryFn: async () => (await api.get<Paged<any>>('/leads', { params: { page, q: q || undefined, archived: true, ...vf.params } })).data,
    placeholderData: (p) => p,
  });

  const restore = useMutation({
    mutationFn: async (id: number) => (await api.post(`/leads/${id}/restore`)).data,
    onSuccess: (lead) => {
      message.success(`Lead ${lead.number} moved back to Leads`);
      qc.invalidateQueries({ queryKey: ['/leads'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader
        title="Archive"
        sub="Customers who stopped the process: leads marked lost and quotations the customer rejected."
        extra={<Input.Search allowClear placeholder="Name, phone, number, town" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 240 }} />}
      />
      <Table
        rowKey="id"
        loading={list.isFetching}
        dataSource={list.data?.data}
        scroll={{ x: 'max-content' }}
        onRow={(r) => ({ onClick: () => navigate(`/leads/${r.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: page, total: list.data?.total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'No.', dataIndex: 'number', render: (v, r) => <Link to={`/leads/${r.id}`}>{v}</Link> },
          { title: 'Name', dataIndex: 'name', render: (v) => v || <Typography.Text type="secondary">no name</Typography.Text> },
          { title: 'Phone', dataIndex: 'phone', render: phone },
          { title: 'City', dataIndex: 'city' },
          { title: 'Reason', dataIndex: 'lostReason' },
          {
            title: 'Last quotation',
            render: (_, r) => {
              const qt = r.quotations?.[0];
              return qt ? (
                <span onClick={(e) => e.stopPropagation()}>
                  <Link to={`/quotations/${qt.id}`}>{qt.number}</Link> {inr(qt.grandTotal)} <StatusTag value={qt.status} />
                </span>
              ) : '';
            },
          },
          { title: 'Enquiry', dataIndex: 'enquiryDate', render: date },
          { title: 'Last updated', dataIndex: 'updatedAt', render: date },
          { title: 'Assigned', render: (_, r) => r.assignedTo?.name },
          ...(can('leads:write')
            ? [
                {
                  title: '',
                  render: (_: unknown, r: any) => (
                    <span onClick={(e) => e.stopPropagation()}>
                      <Popconfirm title="Move this lead back to Leads?" okText="Restore" onConfirm={() => restore.mutate(r.id)}>
                        <Button size="small" icon={<UndoOutlined />} loading={restore.isPending && restore.variables === r.id}>
                          Restore
                        </Button>
                      </Popconfirm>
                    </span>
                  ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
