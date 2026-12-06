import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Col, Form, Input, Row, Select, type FormInstance } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import CrudPage from '../../components/CrudPage';
import { OrderSelect, StatusTag, UserSelect } from '../../components/common';
import { date } from '../../lib/format';
import { options } from '../../lib/labels';

export interface StageConfig {
  title: string;
  /** API path under /execution, also the page's route segment */
  stage: string;
  /** date columns of this stage: the first is the main date shown in the list */
  dateFields: { name: string; title: string }[];
  statuses?: string[];
  columns: ColumnsType<any>;
  fields: (ctx: { editing: any | null; form: FormInstance }) => ReactNode;
  numberFields?: string[];
  defaults?: Record<string, unknown>;
}

/** Dates are sent at local noon so the calendar day survives any time-zone difference with the server. */
const toIso = (v: dayjs.Dayjs | null | undefined) => (v ? v.hour(12).minute(0).second(0).millisecond(0).toISOString() : null);

/** One Execution stage: a list of records, each tied to a sales order, with an add / edit form. */
export default function StagePage(c: StageConfig) {
  const [params, setParams] = useSearchParams();
  const salesOrderId = Number(params.get('salesOrderId')) || undefined;
  const dateNames = c.dateFields.map((d) => d.name);

  const columns: ColumnsType<any> = [
    { title: 'Number', dataIndex: 'number', width: 150 },
    {
      title: 'Sales order',
      key: 'order',
      render: (_, r) => <Link to={`/orders/${r.salesOrder.id}`}>{r.salesOrder.number}</Link>,
    },
    {
      title: 'Customer',
      key: 'customer',
      render: (_, r) => [r.salesOrder.customer.name, r.salesOrder.customer.city].filter(Boolean).join(', '),
    },
    ...c.dateFields.map((d) => ({ title: d.title, dataIndex: d.name, render: date })),
    ...c.columns,
    { title: 'Assigned to', key: 'assignedTo', render: (_: unknown, r: any) => r.assignedTo?.name },
    ...(c.statuses ? [{ title: 'Status', dataIndex: 'status', render: (v: string) => <StatusTag value={v} /> }] : []),
  ];

  return (
    <CrudPage
      // remount when the order filter in the URL changes, so the list and the form defaults follow it
      key={salesOrderId ?? 'all'}
      title={c.title}
      endpoint={`/execution/${c.stage}`}
      perm="execution"
      modalWidth={720}
      numberFields={c.numberFields}
      initialParams={salesOrderId ? { salesOrderId } : undefined}
      banner={
        salesOrderId ? (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message="Showing records for one sales order only."
            action={
              <Button size="small" onClick={() => setParams({})}>
                Show all
              </Button>
            }
          />
        ) : undefined
      }
      defaults={{ ...c.defaults, salesOrderId, [dateNames[0]]: dayjs() }}
      toForm={(row) => {
        const v = { ...row };
        for (const n of dateNames) v[n] = row[n] ? dayjs(row[n]) : null;
        return v;
      }}
      toPayload={(values) => {
        // a cleared field arrives as undefined, which JSON would drop: send null so the server clears it
        const body: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(values)) body[k] = v === undefined ? null : v;
        for (const n of dateNames) body[n] = toIso(values[n]);
        return body;
      }}
      filters={
        c.statuses
          ? (p, set) => (
              <Select
                allowClear
                placeholder="Status"
                style={{ width: 150 }}
                value={p.status}
                options={options(c.statuses!)}
                onChange={(v) => set({ status: v })}
              />
            )
          : undefined
      }
      columns={columns}
      fields={(ctx) => (
        <>
          <Row gutter={12}>
            <Col span={14}>
              <Form.Item name="salesOrderId" label="Sales order" rules={[{ required: true, message: 'Pick the sales order' }]}>
                <OrderSelect initial={ctx.editing ? { ...ctx.editing.salesOrder } : undefined} />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="assignedToId" label="Assigned to">
                <UserSelect />
              </Form.Item>
            </Col>
          </Row>
          {c.fields(ctx)}
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={2} />
          </Form.Item>
        </>
      )}
    />
  );
}

export const statusField = (statuses: string[]) => (
  <Form.Item name="status" label="Status" rules={[{ required: true }]}>
    <Select options={options(statuses)} />
  </Form.Item>
);
