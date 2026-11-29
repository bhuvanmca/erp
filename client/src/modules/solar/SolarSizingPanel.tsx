import { useState } from 'react';
import { Alert, App, Button, Card, Col, Form, InputNumber, Row, Select, Space, Switch, Typography, type FormInstance } from 'antd';
import { CalculatorOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { inr } from '../../lib/format';

interface Props {
  form: FormInstance;
  customerType?: string;
}

const SYSTEM_TYPES = [
  { value: 'ON_GRID', label: 'On-grid' },
  { value: 'OFF_GRID', label: 'Off-grid' },
  { value: 'HYBRID', label: 'Hybrid' },
];

/**
 * Quotation section for solar jobs. Fields under "solar" are sent with the quotation;
 * the sizing tool fills the line items with panels, inverter and the auto-BOM.
 */
export default function SolarSizingPanel({ form, customerType }: Props) {
  const { message, modal } = App.useApp();
  const enabled = Form.useWatch('solarEnabled', form);
  const systemType = Form.useWatch(['solar', 'systemType'], form) ?? 'ON_GRID';
  const [panelId, setPanelId] = useState<number | undefined>();
  const [inverterId, setInverterId] = useState<number | undefined>();
  const [batteryId, setBatteryId] = useState<number | undefined>();
  const [batteryQty, setBatteryQty] = useState<number>(1);
  const [kwOverride, setKwOverride] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);

  const catalog = useQuery({
    queryKey: ['solar', 'catalog'],
    queryFn: async () => (await api.get('/solar/catalog')).data as any[],
    enabled: !!enabled,
  });
  const of = (c: string) => (catalog.data ?? []).filter((p) => p.solarSpec?.component === c);
  const opt = (p: any, extra: string) => ({ value: p.id, label: `${p.name} · ${extra} · ${inr(p.salePrice)}` });

  const run = async () => {
    const pid = panelId ?? of('PANEL')[0]?.id;
    if (!pid) return message.warning('Add a panel product with solar specs first (Catalogue → Products)');
    setBusy(true);
    try {
      const r = (
        await api.post('/solar/size', {
          monthlyUnits: form.getFieldValue(['solar', 'monthlyUnits']),
          systemKw: kwOverride,
          panelProductId: pid,
          inverterProductId: inverterId ?? null,
          batteryProductId: batteryId ?? null,
          batteryQty,
          customerType: customerType ?? 'RESIDENTIAL',
          systemType,
        })
      ).data;
      const apply = () => {
        form.setFieldsValue({
          items: r.items.map((i: any) => ({ ...i, hsn: i.hsn ?? '' })),
          solar: { ...form.getFieldValue('solar'), systemKw: r.systemKw, panelCount: r.panelCount, subsidyAmount: r.subsidyAmount },
          subject: form.getFieldValue('subject') || `Supply & installation of ${r.systemKw} kWp ${SYSTEM_TYPES.find((s) => s.value === systemType)?.label} solar power plant`,
        });
        setWarnings(r.warnings);
        setInfo(`${r.panelCount} panels → ${r.systemKw} kWp, about ${r.expectedMonthlyUnits} units/month`);
      };
      const hasItems = (form.getFieldValue('items') ?? []).some((i: any) => i?.description);
      if (hasItems) modal.confirm({ title: 'Replace the current items with the calculated bill of materials?', onOk: apply });
      else apply();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      size="small"
      style={{ marginBottom: 16, borderColor: enabled ? '#f5d58a' : undefined }}
      title={
        <Space>
          <ThunderboltOutlined style={{ color: '#f5a623' }} />
          Solar system
          <Form.Item name="solarEnabled" valuePropName="checked" noStyle>
            <Switch size="small" />
          </Form.Item>
        </Space>
      }
    >
      {!enabled ? (
        <Typography.Text type="secondary">Switch on to size a solar plant and add its details to this quotation.</Typography.Text>
      ) : (
        <>
          <Row gutter={12}>
            <Col xs={12} md={6}>
              <Form.Item name={['solar', 'systemType']} label="System type" initialValue="ON_GRID">
                <Select options={SYSTEM_TYPES} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name={['solar', 'monthlyUnits']} label="Monthly units (EB bill)">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item label="Or fix size (kW)">
                <InputNumber min={0} step={0.5} value={kwOverride} onChange={setKwOverride} style={{ width: '100%' }} placeholder="auto" />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item label="Panel">
                <Select
                  value={panelId ?? of('PANEL')[0]?.id}
                  onChange={setPanelId}
                  loading={catalog.isLoading}
                  options={of('PANEL').map((p) => opt(p, `${p.solarSpec.wattage} Wp`))}
                  popupMatchSelectWidth={false}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item label="Inverter">
                <Select
                  allowClear
                  placeholder="Pick automatically"
                  value={inverterId}
                  onChange={setInverterId}
                  options={of('INVERTER').map((p) => opt(p, `${Number(p.solarSpec.capacityKw)} kW`))}
                  popupMatchSelectWidth={false}
                />
              </Form.Item>
            </Col>
            {systemType !== 'ON_GRID' && (
              <>
                <Col xs={12} md={6}>
                  <Form.Item label="Battery">
                    <Select
                      allowClear
                      value={batteryId}
                      onChange={setBatteryId}
                      options={of('BATTERY').map((p) => opt(p, `${Number(p.solarSpec.capacityKw)} kWh`))}
                      popupMatchSelectWidth={false}
                    />
                  </Form.Item>
                </Col>
                <Col xs={12} md={4}>
                  <Form.Item label="Battery qty">
                    <InputNumber min={1} value={batteryQty} onChange={(v) => setBatteryQty(v ?? 1)} style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </>
            )}
            <Col xs={24} md={6} style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 24 }}>
              <Button type="primary" ghost icon={<CalculatorOutlined />} loading={busy} onClick={run}>
                Size & fill items
              </Button>
            </Col>
          </Row>
          {info && <Alert type="success" showIcon message={info} style={{ marginBottom: 8 }} />}
          {warnings.map((w) => (
            <Alert key={w} type="warning" showIcon message={w} style={{ marginBottom: 8 }} />
          ))}
          <Row gutter={12}>
            <Col xs={8} md={6}>
              <Form.Item name={['solar', 'systemKw']} label="System size (kWp)" rules={[{ required: true, message: 'Required' }]}>
                <InputNumber min={0.1} step={0.01} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={8} md={6}>
              <Form.Item name={['solar', 'panelCount']} label="No. of panels">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={8} md={6}>
              <Form.Item name={['solar', 'subsidyAmount']} label="Expected subsidy (₹)" tooltip="Informational; paid by the government to the customer. Not deducted from the invoice." initialValue={0}>
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </>
      )}
    </Card>
  );
}

/** Quotation form values → `solar` request block (null removes it). */
export const solarPayload = (v: any) =>
  v.solarEnabled && v.solar?.systemKw
    ? {
        systemType: v.solar.systemType ?? 'ON_GRID',
        systemKw: Number(v.solar.systemKw),
        monthlyUnits: v.solar.monthlyUnits ?? null,
        panelCount: v.solar.panelCount ?? null,
        subsidyAmount: Number(v.solar.subsidyAmount ?? 0),
      }
    : null;

/** Stored solarSystem → form values. */
export const solarToForm = (s: any) =>
  s
    ? {
        solarEnabled: true,
        solar: {
          systemType: s.systemType,
          systemKw: Number(s.systemKw),
          monthlyUnits: s.monthlyUnits,
          panelCount: s.panelCount,
          subsidyAmount: Number(s.subsidyAmount),
        },
      }
    : { solarEnabled: false };
