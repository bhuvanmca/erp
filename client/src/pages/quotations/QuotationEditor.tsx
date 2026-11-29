import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { App, Button, Card, Col, DatePicker, Form, Input, Row, Space, Spin, Tag } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { CustomerSelect, PageHeader, StateSelect } from '../../components/common';
import ItemsEditor, { cleanItems, emptyLine, itemsToForm } from '../../components/ItemsEditor';
import SolarSizingPanel, { solarPayload, solarToForm } from '../../modules/solar/SolarSizingPanel';

export default function QuotationEditor() {
  const { id } = useParams();
  const editingId = id ? Number(id) : null;
  const [params] = useSearchParams();
  const leadId = params.get('leadId') ? Number(params.get('leadId')) : null;
  const navigate = useNavigate();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { settings, hasFeature } = useAuth();
  const solar = hasFeature('solar');
  const [form] = Form.useForm();
  const [customer, setCustomer] = useState<any | null>(null);
  const placeOfSupply = Form.useWatch('placeOfSupply', form);
  const interState = !!placeOfSupply && !!settings && placeOfSupply !== settings.stateCode;

  const existing = useQuery({
    queryKey: ['quotation', editingId],
    queryFn: async () => (await api.get(`/quotations/${editingId}`)).data,
    enabled: !!editingId,
  });
  const lead = useQuery({
    queryKey: ['lead', leadId],
    queryFn: async () => (await api.get(`/leads/${leadId}`)).data,
    enabled: !!leadId && !editingId,
  });
  const presetCustomerId = params.get('customerId') ? Number(params.get('customerId')) : null;
  const presetCustomer = useQuery({
    queryKey: ['/customers', presetCustomerId],
    queryFn: async () => (await api.get(`/customers/${presetCustomerId}`)).data,
    enabled: !!presetCustomerId && !editingId,
  });

  // Fill the form once the data it depends on has loaded.
  useEffect(() => {
    if (editingId && existing.data) {
      const qd = existing.data;
      setCustomer(qd.customer);
      form.setFieldsValue({
        customerId: qd.customerId,
        subject: qd.subject,
        quoteDate: dayjs(qd.quoteDate),
        validUntil: dayjs(qd.validUntil),
        placeOfSupply: qd.placeOfSupply,
        notes: qd.notes,
        terms: qd.terms,
        items: itemsToForm(qd.items),
        ...solarToForm(qd.solarSystem),
      });
    }
  }, [editingId, existing.data, form]);

  useEffect(() => {
    if (editingId || !settings) return;
    const c = presetCustomer.data;
    if (presetCustomerId && !c) return;
    if (c) setCustomer(c);
    const monthlyUnits = lead.data?.meta?.solar?.monthlyUnits;
    form.setFieldsValue({
      customerId: c?.id,
      placeOfSupply: c?.stateCode ?? settings.stateCode,
      quoteDate: dayjs(),
      validUntil: dayjs().add(Number(settings.quoteValidityDays ?? 15), 'day'),
      terms: settings.quoteTerms,
      items: [{ ...emptyLine }],
      subject: lead.data?.requirement ?? undefined,
      ...(solar ? { solarEnabled: true, solar: { systemType: 'ON_GRID', monthlyUnits, subsidyAmount: 0 } } : {}),
    });
  }, [editingId, settings, presetCustomer.data, lead.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: async (v: any) => {
      const body: any = {
        customerId: v.customerId,
        leadId: editingId ? existing.data?.leadId : leadId,
        subject: v.subject,
        quoteDate: v.quoteDate?.toISOString(),
        validUntil: v.validUntil?.toISOString(),
        placeOfSupply: v.placeOfSupply,
        notes: v.notes,
        terms: v.terms,
        items: cleanItems(v.items),
      };
      if (solar) body.solar = solarPayload(v);
      return (editingId ? await api.put(`/quotations/${editingId}`, body) : await api.post('/quotations', body)).data;
    },
    onSuccess: (q) => {
      message.success(`Quotation ${q.number} saved`);
      qc.invalidateQueries({ queryKey: ['/quotations'] });
      qc.invalidateQueries({ queryKey: ['quotation', q.id] });
      navigate(`/quotations/${q.id}`);
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  if (editingId && existing.isLoading) return <Spin />;

  return (
    <>
      <PageHeader
        title={editingId ? `Edit ${existing.data?.number ?? ''}` : 'New quotation'}
        extra={
          <>
            <Button onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
              Save
            </Button>
          </>
        }
      />
      <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)} requiredMark="optional">
        <Card size="small" style={{ marginBottom: 16 }}>
          <Row gutter={12}>
            <Col xs={24} md={10}>
              <Form.Item name="customerId" label="Customer" rules={[{ required: true, message: 'Choose a customer' }]}>
                <CustomerSelect
                  initial={customer}
                  onPick={(c) => {
                    setCustomer(c ?? null);
                    if (c) form.setFieldsValue({ placeOfSupply: c.stateCode });
                  }}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={5}>
              <Form.Item name="quoteDate" label="Date">
                <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item name="validUntil" label="Valid until">
                <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={5}>
              <Form.Item
                name="placeOfSupply"
                label={
                  <Space>
                    Place of supply {placeOfSupply && <Tag color={interState ? 'orange' : 'green'}>{interState ? 'IGST' : 'CGST + SGST'}</Tag>}
                  </Space>
                }
                rules={[{ required: true }]}
              >
                <StateSelect />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="subject" label="Subject">
                <Input placeholder="e.g. Supply & installation of 3 kWp on-grid solar plant" />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        {solar && <SolarSizingPanel form={form} customerType={customer?.customerType} />}

        <Card size="small" title="Items" style={{ marginBottom: 16 }}>
          <ItemsEditor form={form} interState={interState} />
        </Card>

        <Card size="small">
          <Row gutter={12}>
            <Col xs={24} md={12}>
              <Form.Item name="notes" label="Notes (printed)">
                <Input.TextArea rows={4} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="terms" label="Terms & conditions">
                <Input.TextArea rows={4} />
              </Form.Item>
            </Col>
          </Row>
        </Card>
      </Form>
    </>
  );
}
