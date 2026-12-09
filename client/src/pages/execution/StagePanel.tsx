import { useEffect, useState } from 'react';
import { App, Button, DatePicker, Drawer, Form, Image, Input, Popconfirm, Space, Spin, Switch, Tooltip, Typography, Upload } from 'antd';
import { CameraOutlined, CheckCircleFilled, DeleteOutlined, MinusCircleOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage } from '../../api/client';
import { UserSelect } from '../../components/common';
import { date } from '../../lib/format';

export interface Stage {
  id: number;
  name: string;
}

/** A stage's state as the order list sends it. */
export interface StepSummary {
  doneAt: string | null;
  note: string | null;
  doneBy: { id: number; name: string } | null;
  photos: number;
}

/** Shrinks a phone photo to at most 1600 px on its long side as a JPEG, so uploads are quick and the Pi's card lasts. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the image'))), 'image/jpeg', 0.8));
}

/** A photo fetched with the sign-in header (an <img src> cannot send it). */
function Photo({ id, onDelete, editable }: { id: number; onDelete: () => void; editable: boolean }) {
  const { data: url } = useQuery({
    queryKey: ['/execution/photos', id],
    queryFn: async () => URL.createObjectURL((await api.get(`/execution/photos/${id}`, { responseType: 'blob' })).data),
    staleTime: Infinity,
  });
  return (
    <div style={{ position: 'relative', width: 96, height: 96 }}>
      {url ? <Image src={url} width={96} height={96} style={{ objectFit: 'cover', borderRadius: 6 }} /> : <Spin style={{ margin: 36 }} />}
      {editable && (
        <Popconfirm title="Delete this photo?" onConfirm={onDelete}>
          <Button size="small" danger shape="circle" icon={<DeleteOutlined />} style={{ position: 'absolute', top: 4, right: 4 }} aria-label="Delete photo" />
        </Popconfirm>
      )}
    </div>
  );
}

/** Done/not done, date, who, note and photos for one stage of one order. */
export function StagePanel({ orderId, orderNumber, stage, editable, onClose }: { orderId: number; orderNumber?: string; stage: Stage | null; editable: boolean; onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const [uploading, setUploading] = useState(0);
  const detail = useQuery({
    queryKey: ['/execution', 'order', orderId],
    queryFn: async () => (await api.get(`/execution/orders/${orderId}`)).data,
    enabled: !!stage,
  });
  const step = detail.data?.steps.find((s: any) => s.stageId === stage?.id);
  const done = Form.useWatch('done', form);

  useEffect(() => {
    if (stage && detail.data) {
      form.setFieldsValue({
        done: !!step?.doneAt,
        doneAt: step?.doneAt ? dayjs(step.doneAt) : dayjs(),
        doneById: step?.doneBy?.id,
        note: step?.note ?? '',
      });
    }
  }, [stage, detail.data, step, form]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['/execution'] });

  const save = useMutation({
    mutationFn: async (v: any) =>
      api.put(`/execution/orders/${orderId}/stages/${stage!.id}`, {
        done: v.done,
        ...(v.done ? { doneAt: v.doneAt?.toISOString(), doneById: v.doneById ?? null } : {}),
        note: v.note,
      }),
    onSuccess: () => {
      message.success('Saved');
      refresh();
      onClose();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const removePhoto = useMutation({
    mutationFn: async (id: number) => api.delete(`/execution/photos/${id}`),
    onSuccess: refresh,
    onError: (e) => message.error(errorMessage(e)),
  });

  const upload = async (file: File) => {
    setUploading((n) => n + 1);
    try {
      const blob = await shrink(file);
      await api.post(`/execution/orders/${orderId}/stages/${stage!.id}/photos`, blob, { headers: { 'Content-Type': 'image/jpeg' }, timeout: 120_000 });
      refresh();
    } catch (e) {
      message.error(`${file.name}: ${errorMessage(e)}`);
    } finally {
      setUploading((n) => n - 1);
    }
  };

  return (
    <Drawer
      open={!!stage}
      onClose={onClose}
      width={460}
      title={stage ? `${stage.name}${orderNumber ? ` · ${orderNumber}` : ''}` : ''}
      destroyOnClose
      extra={
        editable && (
          <Button type="primary" onClick={() => form.submit()} loading={save.isPending}>
            Save
          </Button>
        )
      }
    >
      {!detail.data ? (
        <Spin />
      ) : (
        <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)} disabled={!editable}>
          <Form.Item name="done" label="Done" valuePropName="checked">
            <Switch checkedChildren="Done" unCheckedChildren="Not yet" />
          </Form.Item>
          {done && (
            <Space size="middle" wrap>
              <Form.Item name="doneAt" label="Date done" rules={[{ required: true }]}>
                <DatePicker format="DD MMM YYYY" disabledDate={(d) => d.isAfter(dayjs().endOf('day'))} />
              </Form.Item>
              <Form.Item name="doneById" label="Done by">
                <UserSelect allowClear placeholder="Who did it" style={{ width: 200 }} />
              </Form.Item>
            </Space>
          )}
          <Form.Item name="note" label="Note">
            <Input.TextArea rows={3} maxLength={2000} placeholder="What was done, measurements, issues, next steps…" />
          </Form.Item>
        </Form>
      )}

      <Typography.Title level={5} style={{ marginTop: 8 }}>
        Photos
      </Typography.Title>
      <Space wrap size={8}>
        {(step?.photos ?? []).map((p: any) => (
          <Photo key={p.id} id={p.id} editable={editable} onDelete={() => removePhoto.mutate(p.id)} />
        ))}
        {editable && (
          <Upload
            accept="image/*"
            multiple
            showUploadList={false}
            beforeUpload={(file) => {
              upload(file);
              return false;
            }}
          >
            <Button icon={<CameraOutlined />} loading={uploading > 0} style={{ width: 96, height: 96, flexDirection: 'column' }}>
              {uploading > 0 ? 'Uploading' : 'Add photo'}
            </Button>
          </Upload>
        )}
      </Space>
      {!step?.photos?.length && !editable && <Typography.Text type="secondary">No photos</Typography.Text>}
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginTop: 8 }}>
        On a phone, Add photo opens the camera. Photos are shrunk before upload and saved straight away; the rest saves with Save.
      </Typography.Paragraph>
    </Drawer>
  );
}

/** A stage's state in the order table: a tick with its date, or an empty circle; click to open the panel. */
export function StageCell({ step, onOpen }: { step?: StepSummary; onOpen: () => void }) {
  const done = !!step?.doneAt;
  const tip = done
    ? `Done ${date(step!.doneAt)}${step!.doneBy ? ` by ${step!.doneBy.name}` : ''}${step!.note ? ` · ${step!.note}` : ''}`
    : step?.note || step?.photos
      ? `Not done yet${step.note ? ` · ${step.note}` : ''}`
      : 'Not done yet';
  return (
    <Tooltip title={tip}>
      <Button type="text" size="small" onClick={onOpen} style={{ height: 'auto', padding: '2px 6px' }} aria-label={tip}>
        <Space size={4} direction="vertical" style={{ lineHeight: 1.1 }}>
          {done ? <CheckCircleFilled style={{ color: '#0aac23', fontSize: 18 }} /> : <MinusCircleOutlined style={{ color: '#c2c2c2', fontSize: 18 }} />}
          <span style={{ fontSize: 11, color: '#666666' }}>
            {done ? dayjs(step!.doneAt).format('DD MMM') : ' '}
            {step?.photos ? (
              <>
                {' '}
                <CameraOutlined /> {step.photos}
              </>
            ) : null}
          </span>
        </Space>
      </Button>
    </Tooltip>
  );
}
