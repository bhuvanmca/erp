import { Alert, Card, Col, Descriptions, Row, Spin, Statistic } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { api } from '../../api/client';
import { dateTime } from '../../lib/format';

dayjs.extend(relativeTime);

const size = (bytes: number) =>
  bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;

const COUNTS: [string, string][] = [
  ['users', 'Active users'],
  ['leads', 'Leads'],
  ['quotations', 'Quotations'],
  ['orders', 'Sales orders'],
  ['customers', 'Customers'],
  ['products', 'Active products'],
  ['openPOs', 'Open purchase orders'],
];

/** Record counts, database size, uptime and the latest nightly backup. */
export default function AdminOverview() {
  const { data, isLoading } = useQuery({ queryKey: ['/admin/overview'], queryFn: async () => (await api.get('/admin/overview')).data, refetchInterval: 60_000 });
  if (isLoading || !data) return <Spin />;

  const latest = data.backups.latest;
  const stale = !latest || dayjs().diff(dayjs(latest.at), 'hour') > 36;

  return (
    <>
      <Row gutter={[12, 12]}>
        {COUNTS.map(([key, title]) => (
          <Col key={key} xs={12} md={6} xl={3}>
            <Card size="small">
              <Statistic title={title} value={data.counts[key]} />
            </Card>
          </Col>
        ))}
      </Row>
      <Row gutter={16} style={{ marginTop: 16 }}>
        <Col xs={24} md={12}>
          <Card size="small" title="Server">
            <Descriptions size="small" column={1}>
              <Descriptions.Item label="Database size">{size(data.databaseBytes)}</Descriptions.Item>
              <Descriptions.Item label="Running since">
                {dateTime(data.startedAt)} ({dayjs(data.startedAt).fromNow(true)})
              </Descriptions.Item>
              <Descriptions.Item label="Server time">{dateTime(data.serverTime)}</Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card size="small" title="Nightly backup">
            {!data.backups.available ? (
              <Alert type="warning" showIcon message="The backup folder is not visible to the server." description="Check that ./backups is mounted into the api container (docker-compose.yml)." />
            ) : (
              <>
                {stale && <Alert type="error" showIcon style={{ marginBottom: 8 }} message={latest ? 'The latest backup is more than 36 hours old.' : 'No backups found.'} description="Check the 02:30 cron job on the Pi (deploy/backup.sh)." />}
                {latest && (
                  <Descriptions size="small" column={1}>
                    <Descriptions.Item label="Latest">{latest.file}</Descriptions.Item>
                    <Descriptions.Item label="Taken">
                      {dateTime(latest.at)} ({dayjs(latest.at).fromNow()})
                    </Descriptions.Item>
                    <Descriptions.Item label="Size">{size(latest.bytes)}</Descriptions.Item>
                    <Descriptions.Item label="Backups kept">{data.backups.count}</Descriptions.Item>
                  </Descriptions>
                )}
              </>
            )}
          </Card>
        </Col>
      </Row>
    </>
  );
}
