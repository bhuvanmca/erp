import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { App, Button, Card, Col, DatePicker, Form, Input, Row, Spin, Tag } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, SupplierSelect, WarehouseSelect } from '../../components/common';
import ItemsEditor from '../../components/ItemsEditor';

const blank = { productId: null, qty: 1, rate: 0, gstRate: 18 };

export default function POEditor() {
  const { id } = useParams();
  const editingId = id ? Number(id) : null;
  const navigate = useNavigate();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { settings } = useAuth();
  const [form] = Form.useForm();
  const [supplier, setSupplier] = useState<any | null>(null);
  const interState = !!supplier && !!settings && supplier.stateCode !== settings.stateCode;

  const existing = useQuery({
    queryKey: ['po', editingId],
    queryFn: async () => (await api.get(`/purchase-orders/${editingId}`)).data,
    enabled: !!editingId,
  });

  useEffect(() => {
    if (editingId && existing.data) {
      const po = existing.data;
      setSupplier(po.supplier);
      form.setFieldsValue({
        supplierId: po.supplierId,
        warehouseId: po.warehouseId,
        orderDate: dayjs(po.orderDate),
        expectedDate: po.expectedDate ? dayjs(po.expectedDate) : null,
        notes: po.notes,
        items: po.items.map((i: any) => ({ productId: i.productId, qty: Number(i.qty), rate: Number(i.rate), gstRate: Number(i.gstRate), _product: i.product })),
      });
    } else if (!editingId) {
      form.setFieldsValue({ orderDate: dayjs(), items: [{ ...blank }] });
    }
  }, [editingId, existing.data, form]);

  const save = useMutation({
    mutationFn: async (v: any) => {
      const body = {
        supplierId: v.supplierId,
        warehouseId: v.warehouseId,
        orderDate: v.orderDate?.toISOString(),
        expectedDate: v.expectedDate ? v.expectedDate.toISOString() : null,
        notes: v.notes,
        items: (v.items ?? []).map((i: any) => ({ productId: i.productId, qty: Number(i.qty), rate: Number(i.rate ?? 0), gstRate: Number(i.gstRate ?? 0) })),
      };
      return (editingId ? await api.put(`/purchase-orders/${editingId}`, body) : await api.post('/purchase-orders', body)).data;
    },
    onSuccess: (po) => {
      message.success(`Purchase order ${po.number} saved`);
      qc.invalidateQueries({ queryKey: ['/purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['po', po.id] });
      navigate(`/purchase-orders/${po.id}`);
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  if (editingId && existing.isLoading) return <Spin />;

  return (
    <>
      <PageHeader
        title={editingId ? `Edit ${existing.data?.number ?? ''}` : 'New purchase order'}
        extra={
          <>
            <Button onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
              Save draft
            </Button>
          </>
        }
      />
      <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)} requiredMark="optional">
        <Card size="small" style={{ marginBottom: 16 }}>
          <Row gutter={12}>
            <Col xs={24} md={9}>
              <Form.Item name="supplierId" label={<>Supplier {supplier && <Tag style={{ marginLeft: 8 }} color={interState ? 'orange' : 'green'}>{interState ? 'IGST' : 'CGST + SGST'}</Tag>}</>} rules={[{ required: true }]}>
                <SupplierSelect initial={supplier} onPick={(s) => setSupplier(s ?? null)} />
              </Form.Item>
            </Col>
            <Col xs={24} md={5}>
              <Form.Item name="warehouseId" label="Deliver to" rules={[{ required: true }]}>
                <WarehouseSelect />
              </Form.Item>
            </Col>
            <Col xs={12} md={5}>
              <Form.Item name="orderDate" label="PO date">
                <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={5}>
              <Form.Item name="expectedDate" label="Expected delivery">
                <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Card>
        <Card size="small" title="Items" style={{ marginBottom: 16 }}>
          <ItemsEditor form={form} interState={interState} mode="purchase" />
        </Card>
        <Card size="small">
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Card>
      </Form>
    </>
  );
}
