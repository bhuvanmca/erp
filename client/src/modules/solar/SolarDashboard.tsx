import { Card, Col, Row, Statistic } from 'antd';
import { ThunderboltOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { inrShort } from '../../lib/format';
import { fyText, useViewFilter } from '../../lib/viewFilter';

export default function SolarDashboard() {
  const { can } = useAuth();
  const allowed = can('orders:read', 'orders:write', 'quotations:read', 'quotations:write');
  const vf = useViewFilter();
  const { data } = useQuery({
    queryKey: ['solar', 'dashboard', vf.params],
    queryFn: async () => (await api.get('/solar/dashboard', { params: vf.params })).data,
    enabled: allowed,
  });
  if (!allowed || !data) return null;
  const tiles = [
    { title: 'kW sold this month', value: `${data.kwSoldMonth} kW`, sub: `${data.systemsMonth} systems` },
    { title: vf.fy ? `kW sold in ${fyText(vf.fy)}` : 'kW sold this financial year', value: `${data.kwSoldFy} kW`, sub: `${data.systemsFy} systems` },
    { title: 'kW in quotation pipeline', value: `${data.kwInPipeline} kW` },
    { title: vf.fy ? `Customer subsidy (${fyText(vf.fy)} orders)` : 'Customer subsidy (FY orders)', value: inrShort(data.subsidyFy) },
    { title: 'Site surveys due in 7 days', value: data.surveysDueThisWeek },
  ];
  return (
    <Card size="small" style={{ marginTop: 16 }} title={<><ThunderboltOutlined style={{ color: '#f5a623' }} /> Solar</>}>
      <Row gutter={[12, 12]}>
        {tiles.map((t) => (
          <Col key={t.title} xs={12} md={8} xl={4}>
            <Statistic title={t.title} value={t.value} />
            {t.sub && <span style={{ fontSize: 12, color: '#888' }}>{t.sub}</span>}
          </Col>
        ))}
      </Row>
    </Card>
  );
}
