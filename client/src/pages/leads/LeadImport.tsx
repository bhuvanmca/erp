import { useState } from 'react';
import { Alert, App, Button, Checkbox, Form, Modal, Select, Space, Table, Tag, Typography, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { StatusTag, UserSelect } from '../../components/common';
import { date, phone } from '../../lib/format';

type Cell = string | number | boolean | null;
interface Sheet {
  sheet: string;
  rows: Cell[][];
}
interface Result {
  columns: string[];
  ready: number;
  skipped: { row: number; reason: string }[];
  errors: { row: number; reason: string }[];
  preview: { row: number; name: string | null; phone: string; city: string | null; status: string; enquiryDate: string; calls: number; nextFollowUpAt: string | null }[];
  imported?: number;
}

/** Dates become YYYY-MM-DD (the library returns them as UTC midnight); trailing blank rows are dropped. */
function toRows(data: unknown[][]): Cell[][] {
  const rows = data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : ((c ?? null) as Cell))));
  while (rows.length && rows[rows.length - 1].every((c) => c === null || c === '')) rows.pop();
  return rows;
}

const looksLost = (name: string) => /not|lost|drop|cancel/i.test(name);

/** Imports the office's enquiry spreadsheet (.xlsx): check first, then import. */
export default function LeadImport({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [fileName, setFileName] = useState<string>();
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetName, setSheetName] = useState<string>();
  const [markLost, setMarkLost] = useState(false);
  const [assignedToId, setAssignedToId] = useState<number | undefined>(user?.id);
  const [result, setResult] = useState<Result | null>(null);
  const [reading, setReading] = useState(false);

  const sheet = sheets.find((s) => s.sheet === sheetName);

  const pickSheet = (name: string) => {
    setSheetName(name);
    setMarkLost(looksLost(name));
    setResult(null);
  };

  const readFile = async (file: File) => {
    setReading(true);
    setResult(null);
    try {
      const { default: readExcelFile } = await import('read-excel-file/browser');
      const all = (await readExcelFile(file)).map((s) => ({ sheet: s.sheet, rows: toRows(s.data) })).filter((s) => s.rows.length > 1);
      if (!all.length) throw new Error('The file has no sheets with data');
      setFileName(file.name);
      setSheets(all);
      pickSheet((all.find((s) => !looksLost(s.sheet)) ?? all[0]).sheet);
    } catch (e) {
      message.error(`Could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}. Save it as an Excel workbook (.xlsx) and try again.`);
    } finally {
      setReading(false);
    }
  };

  const run = useMutation({
    mutationFn: async (dryRun: boolean) =>
      (await api.post<Result>('/leads/import', { rows: sheet!.rows, markLost, assignedToId, dryRun }, { timeout: 180_000 })).data,
    onSuccess: (r, dryRun) => {
      setResult(r);
      if (!dryRun) {
        message.success(`Imported ${r.imported} leads from "${sheetName}"`);
        qc.invalidateQueries({ queryKey: ['/leads'] });
        qc.invalidateQueries({ queryKey: ['/leads/cities'] });
      }
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const done = result?.imported != null;
  const problems = result ? [...result.errors.map((e) => ({ ...e, kind: 'Problem' })), ...result.skipped.map((e) => ({ ...e, kind: 'Skipped' }))].sort((a, b) => a.row - b.row) : [];

  return (
    <Modal
      title="Import leads from Excel"
      open
      width={900}
      onCancel={onClose}
      footer={
        done ? (
          <Button type="primary" onClick={onClose}>Close</Button>
        ) : (
          <Space>
            <Button onClick={onClose}>Cancel</Button>
            {result ? (
              <Button type="primary" disabled={!result.ready} loading={run.isPending} onClick={() => run.mutate(false)}>
                Import {result.ready} leads
              </Button>
            ) : (
              <Button type="primary" disabled={!sheet} loading={run.isPending} onClick={() => run.mutate(true)}>
                Check file
              </Button>
            )}
          </Space>
        )
      }
    >
      {!done && (
        <>
          <Upload.Dragger
            accept=".xlsx"
            showUploadList={false}
            beforeUpload={(file) => {
              readFile(file);
              return false;
            }}
            disabled={reading || run.isPending}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text">{reading ? 'Reading…' : fileName ? `${fileName}: click to choose another file` : 'Click or drop the enquiry .xlsx file here'}</p>
            <p className="ant-upload-hint">
              The sheet needs a header row with columns such as Date, Customer Name, Mobile number, Location, Call 1, Call 2, Follow up. Other columns are read when
              present: EB Number, EB office, units, bill amount, Required KW, Reference, Quoted Price, Lat &amp; Long.
            </p>
          </Upload.Dragger>

          {sheets.length > 0 && (
            <Form layout="inline" style={{ marginTop: 16, rowGap: 8 }}>
              <Form.Item label="Sheet">
                <Select
                  value={sheetName}
                  onChange={pickSheet}
                  style={{ minWidth: 200 }}
                  options={sheets.map((s) => ({ value: s.sheet, label: `${s.sheet} (${s.rows.length} rows)` }))}
                />
              </Form.Item>
              <Form.Item label="Assign to">
                <UserSelect value={assignedToId} onChange={(v) => { setAssignedToId(v); setResult(null); }} style={{ minWidth: 200 }} allowClear={false} />
              </Form.Item>
              <Form.Item>
                <Checkbox checked={markLost} onChange={(e) => { setMarkLost(e.target.checked); setResult(null); }}>
                  Everyone on this sheet is not interested: import as Lost
                </Checkbox>
              </Form.Item>
            </Form>
          )}
        </>
      )}

      {result && (
        <div style={{ marginTop: 16 }}>
          <Alert
            type={done ? 'success' : result.ready ? 'info' : 'warning'}
            showIcon
            message={
              done
                ? `Imported ${result.imported} leads.`
                : `${result.ready} leads ready to import` +
                  (result.skipped.length ? `, ${result.skipped.length} skipped as duplicates` : '') +
                  (result.errors.length ? `, ${result.errors.length} rows with problems` : '') +
                  '.'
            }
            description={
              <>
                Columns read: {result.columns.map((c) => <Tag key={c}>{c}</Tag>)}
                {!done && (
                  <div style={{ marginTop: 4 }}>
                    Call 1/2/3 become follow-ups with their dates. Rows already in the ERP (same mobile number) are skipped, so importing the same file twice is safe.
                  </div>
                )}
              </>
            }
          />
          {problems.length > 0 && (
            <>
              <Typography.Title level={5} style={{ marginTop: 16 }}>Rows not imported</Typography.Title>
              <Table
                size="small"
                rowKey={(r) => `${r.kind}${r.row}`}
                pagination={false}
                scroll={{ y: 200 }}
                dataSource={problems}
                columns={[
                  { title: 'Row', dataIndex: 'row', width: 70 },
                  { title: '', dataIndex: 'kind', width: 90, render: (v) => <Tag color={v === 'Problem' ? 'red' : 'default'}>{v}</Tag> },
                  { title: 'Reason', dataIndex: 'reason' },
                ]}
              />
            </>
          )}
          {!done && result.preview.length > 0 && (
            <>
              <Typography.Title level={5} style={{ marginTop: 16 }}>Will be imported</Typography.Title>
              <Table
                size="small"
                rowKey="row"
                pagination={false}
                scroll={{ y: 260 }}
                dataSource={result.preview}
                columns={[
                  { title: 'Row', dataIndex: 'row', width: 60 },
                  { title: 'Enquiry', dataIndex: 'enquiryDate', render: date, width: 110 },
                  { title: 'Name', dataIndex: 'name', render: (v) => v || <Typography.Text type="secondary">no name</Typography.Text> },
                  { title: 'Phone', dataIndex: 'phone', render: phone, width: 140 },
                  { title: 'City', dataIndex: 'city' },
                  { title: 'Calls', dataIndex: 'calls', width: 60 },
                  { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} />, width: 100 },
                  { title: 'Follow-up', dataIndex: 'nextFollowUpAt', render: date, width: 110 },
                ]}
              />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
