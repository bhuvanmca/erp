import { useState } from 'react';
import { Alert, App, Button, Checkbox, Form, Modal, Select, Space, Table, Tag, Typography, Upload } from 'antd';
import { DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { WarehouseSelect } from '../../components/common';
import { inr, qty } from '../../lib/format';

type Cell = string | number | boolean | null;
interface Sheet {
  sheet: string;
  rows: Cell[][];
}
interface Result {
  columns: string[];
  created: number;
  updated: number;
  skipped: { row: number; reason: string }[];
  errors: { row: number; reason: string }[];
  newCategories: string[];
  stockNotes: { row: number; reason: string }[];
  stock: { warehouse: string | null; products: number; value: number };
  preview: {
    row: number; action: 'new' | 'update'; sku: string; name: string; category: string | null; type: string | null;
    unit: string | null; hsn: string | null; gstRate: number | null; purchasePrice: number | null; salePrice: number | null;
    openingStock: number | null;
  }[];
  imported?: number;
}

const TEMPLATE = [
  ['SKU', 'Name', 'Category', 'Type', 'Brand', 'Model', 'Unit', 'HSN/SAC', 'GST %', 'Purchase price', 'Sale price', 'Warranty (months)', 'Track serial numbers', 'Reorder level', 'Opening stock', 'Opening serials'],
  ['INV-5K', 'On-grid Inverter 5 kW', 'Inverters', 'Goods', 'GridMax', 'GM-5K', 'Nos', '8504', '5', '38000', '45000', '60', 'Yes', '2', '2', 'GM5K0001, GM5K0002'],
  ['CBL-DC4', 'DC Solar Cable 4 sq.mm', 'Cables', 'Goods', '', '', 'Mtr', '8544', '18', '48', '65', '', 'No', '100', '500', ''],
  ['SVC-INSTALL', 'Installation, Testing & Commissioning', 'Services', 'Service', '', '', 'kW', '995461', '18', '0', '3000', '', 'No', '0', '', ''],
];

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function downloadTemplate() {
  const csv = TEMPLATE.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'product-import-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/** Minimal CSV reader (quoted fields, commas and new lines inside quotes). */
function parseCsv(text: string): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell || null);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell || null);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell || null);
    rows.push(row);
  }
  return rows;
}

/** Dates become YYYY-MM-DD; trailing blank rows are dropped. */
function toRows(data: unknown[][]): Cell[][] {
  const rows = data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : ((c ?? null) as Cell))));
  while (rows.length && rows[rows.length - 1].every((c) => c === null || c === '')) rows.pop();
  return rows;
}

/** Imports products from an Excel (.xlsx) or CSV file: check first, then import. */
export default function ProductImport({ onClose }: { onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [fileName, setFileName] = useState<string>();
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetName, setSheetName] = useState<string>();
  const [updateExisting, setUpdateExisting] = useState(true);
  const [warehouseId, setWarehouseId] = useState<number | undefined>();
  const [result, setResult] = useState<Result | null>(null);
  const [reading, setReading] = useState(false);
  const sheet = sheets.find((s) => s.sheet === sheetName);

  const readFile = async (file: File) => {
    setReading(true);
    setResult(null);
    try {
      let all: Sheet[];
      if (/\.csv$/i.test(file.name)) {
        all = [{ sheet: file.name.replace(/\.csv$/i, ''), rows: toRows(parseCsv(await file.text())) }];
      } else {
        const { default: readExcelFile } = await import('read-excel-file/browser');
        all = (await readExcelFile(file)).map((s) => ({ sheet: s.sheet, rows: toRows(s.data) }));
      }
      all = all.filter((s) => s.rows.length > 1);
      if (!all.length) throw new Error('The file has no sheets with data');
      setFileName(file.name);
      setSheets(all);
      setSheetName(all[0].sheet);
    } catch (e) {
      message.error(`Could not read ${file.name}: ${e instanceof Error ? e.message : String(e)}. Save it as an Excel workbook (.xlsx) or CSV and try again.`);
    } finally {
      setReading(false);
    }
  };

  const run = useMutation({
    mutationFn: async (dryRun: boolean) => (await api.post<Result>('/products/import', { rows: sheet!.rows, updateExisting, warehouseId, dryRun }, { timeout: 180_000 })).data,
    onSuccess: (r, dryRun) => {
      setResult(r);
      if (!dryRun) {
        message.success(`Imported ${r.imported} products`);
        qc.invalidateQueries({ queryKey: ['/products'] });
        qc.invalidateQueries({ queryKey: ['/categories'] });
        qc.invalidateQueries({ queryKey: ['/inventory'] });
      }
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const done = result?.imported != null;
  const total = result ? result.created + result.updated : 0;
  const problems = result
    ? [
        ...result.errors.map((e) => ({ ...e, kind: 'Problem' })),
        ...result.skipped.map((e) => ({ ...e, kind: 'Skipped' })),
        ...result.stockNotes.map((e) => ({ ...e, kind: 'Stock' })),
      ].sort((a, b) => a.row - b.row)
    : [];

  return (
    <Modal
      title="Import products from Excel"
      open
      width={980}
      onCancel={onClose}
      footer={
        done ? (
          <Button type="primary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <Space>
            <Button onClick={onClose}>Cancel</Button>
            {result ? (
              <Button type="primary" disabled={!total} loading={run.isPending} onClick={() => run.mutate(false)}>
                Import {total} products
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
            accept=".xlsx,.csv"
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
            <p className="ant-upload-text">{reading ? 'Reading…' : fileName ? `${fileName}: click to choose another file` : 'Click or drop an .xlsx or .csv file here'}</p>
            <p className="ant-upload-hint">
              Needs a header row with a Name column and at least one more, such as SKU, Category, Unit, HSN/SAC, GST %, Purchase price, Sale price, Brand,
              Model, Warranty, Track serial numbers, Reorder level, Opening stock and Opening serials. Sale price is the rate before GST.
            </p>
          </Upload.Dragger>
          <Space wrap style={{ marginTop: 12 }}>
            <Button icon={<DownloadOutlined />} onClick={downloadTemplate}>
              Download template
            </Button>
          </Space>

          {sheets.length > 0 && (
            <Form layout="inline" style={{ marginTop: 16, rowGap: 8 }}>
              {sheets.length > 1 && (
                <Form.Item label="Sheet">
                  <Select
                    value={sheetName}
                    onChange={(v) => {
                      setSheetName(v);
                      setResult(null);
                    }}
                    style={{ minWidth: 200 }}
                    options={sheets.map((s) => ({ value: s.sheet, label: `${s.sheet} (${s.rows.length} rows)` }))}
                  />
                </Form.Item>
              )}
              <Form.Item label="Opening stock goes into" tooltip="Only used when the sheet has an Opening stock column">
                <WarehouseSelect
                  style={{ minWidth: 200 }}
                  value={warehouseId}
                  onChange={(v) => {
                    setWarehouseId(v);
                    setResult(null);
                  }}
                />
              </Form.Item>
              <Form.Item>
                <Checkbox
                  checked={updateExisting}
                  onChange={(e) => {
                    setUpdateExisting(e.target.checked);
                    setResult(null);
                  }}
                >
                  Update products already in the catalogue (same SKU, or same name when there is no SKU)
                </Checkbox>
              </Form.Item>
            </Form>
          )}
        </>
      )}

      {result && (
        <div style={{ marginTop: 16 }}>
          <Alert
            type={done ? 'success' : total ? 'info' : 'warning'}
            showIcon
            message={
              done
                ? `Imported ${result.imported} products: ${result.created} new, ${result.updated} updated.`
                : `${result.created} new and ${result.updated} to update` +
                  (result.skipped.length ? `, ${result.skipped.length} skipped` : '') +
                  (result.errors.length ? `, ${result.errors.length} rows with problems` : '') +
                  '.'
            }
            description={
              <>
                Columns read: {result.columns.map((c) => <Tag key={c}>{c}</Tag>)}
                {result.stock.products > 0 && (
                  <div style={{ marginTop: 4 }}>
                    Opening stock for {result.stock.products} product(s) into {result.stock.warehouse}, worth {inr(result.stock.value)} at purchase price.
                  </div>
                )}
                {result.newCategories.length > 0 && <div style={{ marginTop: 4 }}>New categories: {result.newCategories.map((c) => <Tag key={c} color="blue">{c}</Tag>)}</div>}
                {!done && (
                  <div style={{ marginTop: 4 }}>
                    Blank cells leave an existing product's value unchanged. New products without a SKU get one made from their name; missing GST defaults to 18%
                    and missing unit to Nos. Opening stock is added only for products with no stock history in that warehouse, so importing the same file
                    twice does not double it.
                  </div>
                )}
              </>
            }
          />
          {problems.length > 0 && (
            <>
              <Typography.Title level={5} style={{ marginTop: 16 }}>
                Rows to check
              </Typography.Title>
              <Table
                size="small"
                rowKey={(r) => `${r.kind}${r.row}`}
                pagination={false}
                scroll={{ y: 200 }}
                dataSource={problems}
                columns={[
                  { title: 'Row', dataIndex: 'row', width: 70 },
                  { title: '', dataIndex: 'kind', width: 90, render: (v) => <Tag color={v === 'Problem' ? 'red' : v === 'Stock' ? 'orange' : 'default'}>{v}</Tag> },
                  { title: 'Reason', dataIndex: 'reason' },
                ]}
              />
            </>
          )}
          {!done && result.preview.length > 0 && (
            <>
              <Typography.Title level={5} style={{ marginTop: 16 }}>
                Will be imported
              </Typography.Title>
              <Table
                size="small"
                rowKey="row"
                pagination={false}
                scroll={{ y: 280, x: 'max-content' }}
                dataSource={result.preview}
                columns={[
                  { title: 'Row', dataIndex: 'row', width: 60 },
                  { title: '', dataIndex: 'action', width: 80, render: (v) => (v === 'new' ? <Tag color="green">New</Tag> : <Tag color="blue">Update</Tag>) },
                  { title: 'SKU', dataIndex: 'sku' },
                  { title: 'Name', dataIndex: 'name' },
                  { title: 'Category', dataIndex: 'category' },
                  { title: 'Unit', dataIndex: 'unit' },
                  { title: 'HSN/SAC', dataIndex: 'hsn' },
                  { title: 'GST', dataIndex: 'gstRate', render: (v) => (v != null ? `${v}%` : '') },
                  { title: 'Purchase', dataIndex: 'purchasePrice', align: 'right', render: (v) => (v != null ? inr(v) : '') },
                  { title: 'Sale', dataIndex: 'salePrice', align: 'right', render: (v) => (v != null ? inr(v) : '') },
                  { title: 'Opening stock', dataIndex: 'openingStock', align: 'right', render: (v, r) => (v != null ? `${qty(v)} ${r.unit ?? ''}` : '') },
                ]}
              />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
