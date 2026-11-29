import { Col, Form, InputNumber, Row, Select } from 'antd';

export const SOLAR_COMPONENTS = ['PANEL', 'INVERTER', 'BATTERY', 'STRUCTURE', 'CABLE', 'BOS', 'SERVICE'];
const COMPONENT_LABELS: Record<string, string> = {
  PANEL: 'Solar panel',
  INVERTER: 'Inverter',
  BATTERY: 'Battery',
  STRUCTURE: 'Mounting structure',
  CABLE: 'Cable',
  BOS: 'Balance of system (ACDB, earthing…)',
  SERVICE: 'Service (installation, liaison)',
};

export const solarSpecToForm = (s: any) =>
  s
    ? {
        component: s.component,
        wattage: s.wattage ?? null,
        capacityKw: s.capacityKw != null ? Number(s.capacityKw) : null,
        bomPerKw: s.bomPerKw != null ? Number(s.bomPerKw) : null,
        bomPerSystem: s.bomPerSystem != null ? Number(s.bomPerSystem) : null,
      }
    : { component: undefined };

/** Product-form section: what the product is in a solar system and how auto-BOM adds it. */
export default function SolarSpecFields() {
  const component = Form.useWatch(['solarSpec', 'component']);
  const autoBom = component && !['PANEL', 'INVERTER', 'BATTERY'].includes(component);
  return (
    <Row gutter={12}>
      <Col xs={24} md={8}>
        <Form.Item name={['solarSpec', 'component']} label="Solar component">
          <Select allowClear placeholder="Not a solar item" options={SOLAR_COMPONENTS.map((c) => ({ value: c, label: COMPONENT_LABELS[c] }))} />
        </Form.Item>
      </Col>
      {component === 'PANEL' && (
        <Col xs={12} md={8}>
          <Form.Item name={['solarSpec', 'wattage']} label="Module wattage (Wp)" rules={[{ required: true }]}>
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
      )}
      {(component === 'INVERTER' || component === 'BATTERY') && (
        <Col xs={12} md={8}>
          <Form.Item name={['solarSpec', 'capacityKw']} label={component === 'BATTERY' ? 'Capacity (kWh)' : 'Rated capacity (kW)'} rules={[{ required: true }]}>
            <InputNumber min={0.1} step={0.5} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
      )}
      {autoBom && (
        <>
          <Col xs={12} md={8}>
            <Form.Item name={['solarSpec', 'bomPerKw']} label="Auto-BOM qty per kW" tooltip="e.g. structure 1 kW per kW, DC cable 8 m per kW">
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item name={['solarSpec', 'bomPerSystem']} label="Auto-BOM qty per system" tooltip="e.g. 1 ACDB, 3 earthing kits per system">
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </>
      )}
    </Row>
  );
}
