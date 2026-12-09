import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, App, Button, Card, Form, Result, Spin } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/common';
import ItemsEditor, { cleanItems, itemsToForm } from '../../components/ItemsEditor';
import { qty } from '../../lib/format';

/** Add, remove and change the items of an open sales order. */
export default function OrderItemsEditor() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { settings } = useAuth();
  const [form] = Form.useForm();
  const { data: o, isLoading } = useQuery({ queryKey: ['order', id], queryFn: async () => (await api.get(`/orders/${id}`)).data });

  useEffect(() => {
    if (o) form.setFieldsValue({ items: itemsToForm(o.items) });
  }, [o, form]);

  const save = useMutation({
    mutationFn: async (v: any) => (await api.put(`/orders/${id}/items`, { items: cleanItems(v.items) })).data,
    onSuccess: (order) => {
      message.success('Items saved');
      qc.setQueryData(['order', id], order);
      qc.invalidateQueries({ queryKey: ['/orders'] });
      navigate(`/orders/${id}`);
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  if (isLoading || !o || !settings) return <Spin />;
  if (!['CONFIRMED', 'IN_PROGRESS'].includes(o.status))
    return <Result status="warning" title={`Order ${o.number} is ${o.status.toLowerCase()}`} subTitle="Only confirmed or in-progress orders can be edited." extra={<Button onClick={() => navigate(`/orders/${id}`)}>Back to order</Button>} />;

  const issued = o.items.filter((i: any) => Number(i.issuedQty) > 0);

  return (
    <>
      <PageHeader
        title={`Edit items · ${o.number}`}
        sub={o.customer.name}
        extra={
          <>
            <Button onClick={() => navigate(`/orders/${id}`)}>Cancel</Button>
            <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
              Save items
            </Button>
          </>
        }
      />
      {issued.length > 0 && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Some items have stock issued against them"
          description={
            <>
              These lines cannot be removed, their product cannot be changed, and their quantity cannot go below what has been issued:{' '}
              {issued.map((i: any) => `${i.description} (${qty(i.issuedQty)} ${i.unit} issued)`).join('; ')}.
            </>
          }
        />
      )}
      <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
        <Card size="small" title="Items">
          <ItemsEditor form={form} interState={o.isInterState} />
        </Card>
      </Form>
    </>
  );
}
