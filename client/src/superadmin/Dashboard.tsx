import { Card, Col, List, Row, Spin, Statistic, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { PageHeader } from '../components/common';
import { dateTime } from '../lib/format';
import { LEVEL_COLOR, ago, bytes, duration, hoursSince, type Level } from './format';
import { MiniMeter, statusOf, type Status } from './Meter';

interface TileProps {
  title: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  level?: Level;
  to?: string;
  /** A small bar under the figure, for values measured against a limit. */
  meter?: { ratio: number; status: Status };
}

const LEVEL_OF: Record<Status, Level> = { good: 'ok', warning: 'warn', critical: 'bad' };

function Tile({ title, value, note, level, to, meter }: TileProps) {
  const navigate = useNavigate();
  return (
    <Col xs={12} md={8} xl={6}>
      <Card
        size="small"
        hoverable={!!to}
        onClick={to ? () => navigate(to) : undefined}
        style={{ borderTop: level ? `3px solid ${LEVEL_COLOR[level]}` : undefined, height: '100%' }}
      >
        <Statistic title={title} value={value as string} valueStyle={{ fontSize: 22, color: level && level !== 'ok' ? LEVEL_COLOR[level] : undefined }} />
        {meter && <MiniMeter ratio={meter.ratio} status={meter.status} />}
        {note && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{note}</Typography.Text>}
      </Card>
    </Col>
  );
}

/** At-a-glance health of the business system: is it up, backed up, secure, and busy. */
export default function Dashboard() {
  const navigate = useNavigate();
  const { data: d, isLoading } = useQuery({
    queryKey: ['/admin/dashboard'],
    queryFn: async () => (await api.get('/admin/dashboard')).data,
    refetchInterval: 60_000,
  });
  if (isLoading || !d) return <Spin />;

  const h = d.health;
  const backupAge = hoursSince(d.backups.latest?.at);
  const diskUsed = h.disk ? 1 - h.disk.freeBytes / h.disk.totalBytes : null;
  const diskStatus = diskUsed == null ? null : statusOf(diskUsed, 0.8, 0.9);
  const memUsed = 1 - h.memory.freeBytes / h.memory.totalBytes;
  const memStatus = statusOf(memUsed, 0.8, 0.9);
  const tempStatus = h.cpuTempC == null ? null : statusOf(h.cpuTempC, 75, 80);
  const no2fa = d.users.superAdmins - d.users.superWith2fa;

  return (
    <>
      <PageHeader title="Dashboard" sub={`Updated ${dateTime(h.serverTime)}`} />

      <Typography.Title level={5}>System</Typography.Title>
      <Row gutter={[12, 12]}>
        <Tile title="Database" value={h.database.ok ? 'Online' : 'Down'} note={h.database.ok ? `${h.database.ms} ms · ${bytes(h.database.bytes)}` : 'The API cannot reach it'} level={h.database.ok ? 'ok' : 'bad'} to="/superadmin/system" />
        <Tile
          title="Last backup"
          value={d.backups.latest ? ago(d.backups.latest.at) : 'None'}
          note={d.backups.latest ? `${bytes(d.backups.latest.bytes)} · ${d.backups.count} kept` : 'No backup files found'}
          level={backupAge > 36 ? 'bad' : backupAge > 26 ? 'warn' : 'ok'}
          to="/superadmin/backups"
        />
        <Tile
          title="Disk free"
          value={h.disk ? bytes(h.disk.freeBytes) : '—'}
          note={h.disk ? `${Math.round((diskUsed ?? 0) * 100)}% of ${bytes(h.disk.totalBytes)} used` : undefined}
          level={diskStatus ? LEVEL_OF[diskStatus] : undefined}
          meter={diskStatus && diskUsed != null ? { ratio: diskUsed, status: diskStatus } : undefined}
          to="/superadmin/system"
        />
        <Tile
          title="CPU temperature"
          value={h.cpuTempC != null ? `${h.cpuTempC} °C` : '—'}
          note={`Load ${h.load[0]} · ${h.cpus} cores`}
          level={tempStatus ? LEVEL_OF[tempStatus] : undefined}
          meter={tempStatus ? { ratio: h.cpuTempC / 90, status: tempStatus } : undefined}
          to="/superadmin/system"
        />
        <Tile title="Memory used" value={`${Math.round(memUsed * 100)}%`} note={`${bytes(h.memory.totalBytes - h.memory.freeBytes)} of ${bytes(h.memory.totalBytes)}`} level={LEVEL_OF[memStatus]} meter={{ ratio: memUsed, status: memStatus }} />
        <Tile title="Pi running for" value={duration(h.hostUptimeSec)} note={`App restarted ${ago(h.apiStartedAt)}`} />
        <Tile
          title="Maintenance mode"
          value={d.system?.maintenanceMode ? 'On' : 'Off'}
          note={d.system?.announcement ? 'Announcement is showing' : 'No announcement'}
          level={d.system?.maintenanceMode ? 'warn' : 'ok'}
          to="/superadmin/system"
        />
      </Row>

      <Typography.Title level={5} style={{ marginTop: 20 }}>
        People and security
      </Typography.Title>
      <Row gutter={[12, 12]}>
        <Tile title="Active users" value={d.users.active} note={`${d.users.signedInToday} signed in today`} to="/superadmin/users" />
        <Tile
          title="Two-step verification"
          value={`${d.users.superWith2fa} of ${d.users.superAdmins}`}
          note={no2fa ? `${no2fa} super admin(s) without it` : 'All super admins protected'}
          level={no2fa ? 'warn' : 'ok'}
          to="/superadmin/security"
        />
        <Tile title="Failed sign-ins (7 days)" value={d.failedLogins.count} level={d.failedLogins.count > 20 ? 'bad' : d.failedLogins.count > 5 ? 'warn' : 'ok'} to="/superadmin/security" />
      </Row>

      <Typography.Title level={5} style={{ marginTop: 20 }}>
        Business data
      </Typography.Title>
      <Row gutter={[12, 12]}>
        <Tile title="Leads" value={d.counts.leads} />
        <Tile title="Quotations" value={d.counts.quotations} />
        <Tile title="Sales orders" value={d.counts.orders} />
        <Tile title="Customers" value={d.counts.customers} />
        <Tile title="Active products" value={d.counts.products} />
        <Tile title="Open purchase orders" value={d.counts.openPOs} />
      </Row>

      <Row gutter={16} style={{ marginTop: 20 }}>
        <Col xs={24} lg={14}>
          <Card size="small" title="Recent activity" extra={<a onClick={() => navigate('/superadmin/activity')}>All activity</a>}>
            <List
              size="small"
              dataSource={d.recent}
              locale={{ emptyText: 'Nothing yet' }}
              renderItem={(r: any) => (
                <List.Item>
                  <span>
                    <Tag>{r.action}</Tag>
                    {r.entity}
                    {r.entityId ? ` #${r.entityId}` : ''}
                    <Typography.Text type="secondary"> · {r.user?.name ?? 'system'}</Typography.Text>
                  </span>
                  <Typography.Text type="secondary">{ago(r.createdAt)}</Typography.Text>
                </List.Item>
              )}
            />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title="Failed sign-ins" extra={<a onClick={() => navigate('/superadmin/security')}>Details</a>}>
            <List
              size="small"
              dataSource={d.failedLogins.latest}
              locale={{ emptyText: 'None in the last 7 days' }}
              renderItem={(r: any) => (
                <List.Item>
                  <span>
                    {r.data?.email ?? '—'}
                    <Typography.Text type="secondary"> · {r.data?.reason}</Typography.Text>
                  </span>
                  <Typography.Text type="secondary">{ago(r.createdAt)}</Typography.Text>
                </List.Item>
              )}
            />
          </Card>
        </Col>
      </Row>
    </>
  );
}
