import type { ReactNode } from 'react';
import { Card, Col, Row, Spin, Typography } from 'antd';
import { ClockCircleOutlined, CloudServerOutlined, CodeOutlined, DashboardOutlined, DatabaseOutlined, FireOutlined, HddOutlined, RocketOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { dateTime } from '../lib/format';
import { ago, bytes, duration } from './format';
import { Meter, STATUS, statusOf, type Status } from './Meter';

/** Temperature scale and limits for a Raspberry Pi 4 (it slows itself down from about 80–85 °C). */
const TEMP_MAX = 90;
const TEMP_WARN = 75;
const TEMP_CRITICAL = 80;

function Fact({ icon, label, value, note }: { icon: ReactNode; label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <Col xs={24} sm={8}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, border: '1px solid rgba(11,11,11,0.10)', borderRadius: 8, height: '100%' }}>
        <div style={{ width: 40, height: 40, borderRadius: 8, background: '#efeaff', color: '#6d4aff', display: 'grid', placeItems: 'center', fontSize: 18, flex: 'none' }}>{icon}</div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12, color: '#666666' }}>{label}</div>
          <div style={{ fontWeight: 600, color: '#191919' }}>{value}</div>
          {note && <div style={{ fontSize: 12, color: '#666666' }}>{note}</div>}
        </div>
      </div>
    </Col>
  );
}

/** How the Raspberry Pi and the services on it are doing, as meters with a status for each. */
export default function PiHealth() {
  const { data: h } = useQuery({ queryKey: ['/admin/health'], queryFn: async () => (await api.get('/admin/health')).data, refetchInterval: 15_000 });

  if (!h) {
    return (
      <Card size="small" title="Raspberry Pi health">
        <Spin />
      </Card>
    );
  }

  const memUsed = (h.memory.totalBytes - h.memory.freeBytes) / h.memory.totalBytes;
  const diskUsed = h.disk ? (h.disk.totalBytes - h.disk.freeBytes) / h.disk.totalBytes : null;
  const loadPerCore = h.load[0] / h.cpus;
  const dbStatus: Status = !h.database.ok ? 'critical' : statusOf(h.database.ms, 200, 1000);

  const checks: { name: string; status: Status }[] = [
    { name: 'Database', status: dbStatus },
    ...(h.cpuTempC != null ? [{ name: 'CPU temperature', status: statusOf(h.cpuTempC, TEMP_WARN, TEMP_CRITICAL) }] : []),
    { name: 'CPU load', status: statusOf(loadPerCore, 0.7, 0.9) },
    { name: 'Memory', status: statusOf(memUsed, 0.8, 0.9) },
    ...(diskUsed != null ? [{ name: 'SD card', status: statusOf(diskUsed, 0.8, 0.9) }] : []),
  ];
  const problems = checks.filter((c) => c.status !== 'good');
  const overall: Status = problems.some((p) => p.status === 'critical') ? 'critical' : problems.length ? 'warning' : 'good';

  return (
    <Card size="small" title="Raspberry Pi health" extra={<Typography.Text type="secondary">refreshes every 15 s</Typography.Text>}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 14px',
          borderRadius: 8,
          background: STATUS[overall].track,
          marginBottom: 8,
        }}
      >
        <span style={{ fontSize: 26, lineHeight: 1 }}>{STATUS[overall].icon}</span>
        <div>
          <div style={{ fontWeight: 600, color: '#191919' }}>
            {overall === 'good' ? 'All systems normal' : `${problems.length} ${problems.length === 1 ? 'needs' : 'need'} attention`}
          </div>
          <div style={{ fontSize: 12, color: '#666666' }}>
            {overall === 'good' ? `Checked ${dateTime(h.serverTime)}` : problems.map((p) => `${p.name}: ${STATUS[p.status].label.toLowerCase()}`).join(' · ')}
          </div>
        </div>
      </div>

      <Meter
        icon={<DatabaseOutlined />}
        label="Database"
        ratio={h.database.ok ? Math.min(1, h.database.ms / 1000) : 1}
        status={dbStatus}
        statusWords={{ good: 'Fast', warning: 'Slow', critical: h.database.ok ? 'Very slow' : 'Down' }}
        figure={h.database.ok ? `${h.database.ms} ms` : 'Not reachable'}
        hint={h.database.ok ? `Answered in ${h.database.ms} ms; size ${bytes(h.database.bytes)}. Slow above 200 ms, very slow above 1 s.` : 'The app cannot reach the database.'}
      />
      {h.cpuTempC != null && (
        <Meter
          icon={<FireOutlined />}
          label="CPU temperature"
          ratio={h.cpuTempC / TEMP_MAX}
          status={statusOf(h.cpuTempC, TEMP_WARN, TEMP_CRITICAL)}
          statusWords={{ good: 'Normal', warning: 'Warm', critical: 'Too hot' }}
          figure={`${h.cpuTempC} °C`}
          hint={`Warm from ${TEMP_WARN} °C, too hot from ${TEMP_CRITICAL} °C (the Pi slows itself down to cool). A case fan or better airflow helps.`}
        />
      )}
      <Meter
        icon={<DashboardOutlined />}
        label="CPU load"
        ratio={loadPerCore}
        status={statusOf(loadPerCore, 0.7, 0.9)}
        statusWords={{ good: 'Normal', warning: 'Busy', critical: 'Overloaded' }}
        figure={`${Math.round(loadPerCore * 100)}%`}
        hint={`Average load ${h.load.join(' / ')} over 1 / 5 / 15 minutes on ${h.cpus} cores.`}
      />
      <Meter
        icon={<CloudServerOutlined />}
        label="Memory"
        ratio={memUsed}
        status={statusOf(memUsed, 0.8, 0.9)}
        figure={`${bytes(h.memory.totalBytes - h.memory.freeBytes)} of ${bytes(h.memory.totalBytes)}`}
        hint={`${Math.round(memUsed * 100)}% in use. High from 80%, critical from 90%.`}
      />
      {diskUsed != null && (
        <Meter
          icon={<HddOutlined />}
          label="SD card"
          ratio={diskUsed}
          status={statusOf(diskUsed, 0.8, 0.9)}
          statusWords={{ warning: 'Filling up', critical: 'Nearly full' }}
          figure={`${bytes(h.disk.freeBytes)} free`}
          hint={`${Math.round(diskUsed * 100)}% used of ${bytes(h.disk.totalBytes)}. Backups and the database live here.`}
        />
      )}

      <Row gutter={[12, 12]} style={{ marginTop: 12 }}>
        <Fact icon={<ClockCircleOutlined />} label="Pi running for" value={duration(h.hostUptimeSec)} note="since last power-on" />
        <Fact icon={<RocketOutlined />} label="App started" value={ago(h.apiStartedAt)} note={dateTime(h.apiStartedAt)} />
        <Fact icon={<CodeOutlined />} label="Node.js" value={h.node} note="server runtime" />
      </Row>
    </Card>
  );
}
