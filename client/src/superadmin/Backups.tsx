import { Alert, App, Button, Card, Space, Table, Typography } from 'antd';
import { CloudDownloadOutlined, DatabaseOutlined, FileExcelOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { PageHeader } from '../components/common';
import { dateTime } from '../lib/format';
import { ago, bytes } from './format';

/** Fetches a file through the API (it needs the sign-in header) and saves it. */
async function download(url: string, fallbackName: string) {
  const r = await api.get(url, { responseType: 'blob', timeout: 300_000 });
  const name = /filename="?([^";]+)"?/.exec(r.headers['content-disposition'] ?? '')?.[1] ?? fallbackName;
  const href = URL.createObjectURL(r.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  URL.revokeObjectURL(href);
}

/** Database backups (nightly and on demand) and a full Excel export of the business data. */
export default function Backups() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['/admin/backups'], queryFn: async () => (await api.get('/admin/backups')).data as { available: boolean; files: any[] } });

  const backupNow = useMutation({
    mutationFn: async () => (await api.post('/admin/backups', {}, { timeout: 300_000 })).data,
    onSuccess: (r) => {
      message.success(`Backup ${r.file} saved (${bytes(r.bytes)})`);
      qc.invalidateQueries({ queryKey: ['/admin/backups'] });
      qc.invalidateQueries({ queryKey: ['/admin/dashboard'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });
  const exportAll = useMutation({
    mutationFn: async () => download('/admin/export', 'erp-export.xlsx'),
    onError: (e) => message.error(errorMessage(e)),
  });
  const get = useMutation({
    mutationFn: async (file: string) => download(`/admin/backups/${encodeURIComponent(file)}`, file),
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="Backups & data" />
      <Card
        size="small"
        title={<Space><DatabaseOutlined />Database backups</Space>}
        extra={
          <Button type="primary" onClick={() => backupNow.mutate()} loading={backupNow.isPending}>
            Back up now
          </Button>
        }
      >
        {list.data && !list.data.available && <Alert type="error" showIcon style={{ marginBottom: 12 }} message="The backup folder is not available to the server." />}
        <Table
          size="small"
          rowKey="file"
          loading={list.isLoading}
          dataSource={list.data?.files}
          pagination={{ pageSize: 10, showSizeChanger: false }}
          locale={{ emptyText: 'No backups yet' }}
          columns={[
            { title: 'File', dataIndex: 'file' },
            { title: 'Taken', dataIndex: 'at', render: (v) => `${dateTime(v)} (${ago(v)})` },
            { title: 'Size', dataIndex: 'bytes', align: 'right', render: bytes },
            {
              title: '',
              render: (_, r) => (
                <Button size="small" icon={<CloudDownloadOutlined />} loading={get.isPending && get.variables === r.file} onClick={() => get.mutate(r.file)}>
                  Download
                </Button>
              ),
            },
          ]}
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0, fontSize: 12 }}>
          A backup runs every night at 02:30 and the last 14 are kept on the Pi. Download one now and then and keep it off the Pi (Google Drive, a USB stick): if the SD card
          fails, backups stored on it are lost too. Restoring is done on the Pi by a technician:{' '}
          <Typography.Text code>gunzip -c backups/FILE | docker compose exec -T db psql -U erp -d erp</Typography.Text>
        </Typography.Paragraph>
      </Card>

      <Card size="small" title={<Space><FileExcelOutlined />Export all data</Space>} style={{ marginTop: 16 }}>
        <Typography.Paragraph>
          One Excel workbook with a sheet each for customers, leads, products, stock, quotations and their items, sales orders and their items, purchase orders and
          suppliers. Useful for your accountant or for keeping a readable copy. It is not a backup: restore from the database backups above.
        </Typography.Paragraph>
        <Button icon={<FileExcelOutlined />} onClick={() => exportAll.mutate()} loading={exportAll.isPending}>
          Download Excel export
        </Button>
      </Card>
    </>
  );
}
