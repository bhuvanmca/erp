import { useState } from 'react';
import { App, Button, Card, Col, DatePicker, Form, Input, InputNumber, List, Modal, Row, Select, Space, Tag, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage } from '../../api/client';
import { UserSelect } from '../../components/common';
import { dateTime } from '../../lib/format';
import { label, options } from '../../lib/labels';

const ROOFS = ['RCC', 'METAL_SHEET', 'TILE', 'GROUND_MOUNT', 'OTHER'];
const SHADING = ['NONE', 'PARTIAL', 'HEAVY'];
const num = (v: unknown) => (v == null ? null : Number(v));

/** Site surveys for a lead (solar add-on). */
export default function SolarSurveys({ leadId, canWrite, ebConsumerNo }: { leadId: number; canWrite: boolean; ebConsumerNo?: string }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const [editing, setEditing] = useState<any | null>(null);
  const [open, setOpen] = useState(false);
  const key = ['solar', 'surveys', leadId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: async () => (await api.get(`/solar/leads/${leadId}/surveys`)).data as any[] });

  const save = useMutation({
    mutationFn: async (v: any) => {
      const body = { ...v, scheduledAt: v.scheduledAt?.toISOString(), completedAt: v.completedAt ? v.completedAt.toISOString() : null };
      return editing ? api.put(`/solar/surveys/${editing.id}`, body) : api.post(`/solar/leads/${leadId}/surveys`, body);
    },
    onSuccess: () => {
      message.success('Survey saved');
      setOpen(false);
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['lead', leadId] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const openForm = (s: any | null) => {
    setEditing(s);
    form.resetFields();
    form.setFieldsValue(
      s
        ? {
            ...s,
            scheduledAt: dayjs(s.scheduledAt),
            completedAt: s.completedAt ? dayjs(s.completedAt) : null,
            usableAreaSqft: num(s.usableAreaSqft),
            sanctionedLoadKw: num(s.sanctionedLoadKw),
            recommendedKw: num(s.recommendedKw),
          }
        : { scheduledAt: dayjs().add(1, 'day').hour(10).minute(0), ebConsumerNo },
    );
    setOpen(true);
  };

  return (
    <Card
      size="small"
      title="Site surveys"
      extra={canWrite && <Button size="small" icon={<PlusOutlined />} onClick={() => openForm(null)}>Schedule</Button>}
    >
      <List
        loading={isLoading}
        dataSource={data ?? []}
        locale={{ emptyText: 'No survey yet' }}
        renderItem={(s: any) => (
          <List.Item actions={canWrite ? [<a key="e" onClick={() => openForm(s)}>{s.completedAt ? 'Edit' : 'Record result'}</a>] : []}>
            <List.Item.Meta
              title={
                <Space wrap>
                  {dateTime(s.scheduledAt)}
                  {s.completedAt ? <Tag color="green">Done</Tag> : <Tag color="gold">Scheduled</Tag>}
                  {s.surveyor && <Typography.Text type="secondary">by {s.surveyor.name}</Typography.Text>}
                </Space>
              }
              description={
                s.completedAt ? (
                  <Space wrap size={[12, 0]}>
                    {s.roofType && <span>Roof: {label(s.roofType)}</span>}
                    {s.usableAreaSqft && <span>Area: {Number(s.usableAreaSqft)} sq.ft</span>}
                    {s.shading && <span>Shading: {label(s.shading)}</span>}
                    {s.sanctionedLoadKw && <span>Sanctioned load: {Number(s.sanctionedLoadKw)} kW</span>}
                    {s.phase && <span>{label(s.phase)} phase</span>}
                    {s.recommendedKw && <b>Recommended: {Number(s.recommendedKw)} kW</b>}
                    {s.notes && <span>{s.notes}</span>}
                  </Space>
                ) : (
                  s.notes
                )
              }
            />
          </List.Item>
        )}
      />
      <Modal title={editing ? 'Site survey' : 'Schedule site survey'} open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} confirmLoading={save.isPending} width={680} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
          <Row gutter={12}>
            <Col xs={24} md={12}>
              <Form.Item name="scheduledAt" label="Scheduled for" rules={[{ required: true }]}>
                <DatePicker showTime={{ format: 'h:mm A', minuteStep: 15 }} format="DD MMM YYYY h:mm A" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="surveyorId" label="Surveyor">
                <UserSelect />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="completedAt" label="Completed on (fill after the visit)">
                <DatePicker showTime={{ format: 'h:mm A' }} format="DD MMM YYYY h:mm A" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="roofType" label="Roof">
                <Select allowClear options={options(ROOFS)} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="shading" label="Shading">
                <Select allowClear options={options(SHADING)} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="usableAreaSqft" label="Shadow-free area (sq.ft)">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="sanctionedLoadKw" label="Sanctioned load (kW)">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="phase" label="Supply">
                <Select allowClear options={[{ value: 'SINGLE', label: 'Single phase' }, { value: 'THREE', label: 'Three phase' }]} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="recommendedKw" label="Recommended (kW)">
                <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="ebConsumerNo" label="EB service connection no.">
                <Input />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="notes" label="Notes">
                <Input.TextArea rows={2} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </Card>
  );
}
