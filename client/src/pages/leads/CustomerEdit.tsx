import { App, Col, Form, Input, Modal, Row, Select } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { StateSelect } from '../../components/common';
import { CUSTOMER_TYPES, options } from '../../lib/labels';
import { stateName } from '../../lib/states';
import { normalizePhone } from '../../lib/format';

/** Edits the customer record behind a lead: the name, address and GSTIN printed on quotations and orders. */
export default function CustomerEdit({ customer, solar, onClose }: { customer: any; solar: boolean; onClose: () => void }) {
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const qc = useQueryClient();

  const save = useMutation({
    mutationFn: async (v: any) => (await api.put(`/customers/${customer.id}`, { ...v, stateName: stateName(v.stateCode) })).data,
    onSuccess: () => {
      message.success('Customer updated');
      qc.invalidateQueries({ queryKey: ['lead'] });
      qc.invalidateQueries({ queryKey: ['/customers'] });
      onClose();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <Modal title="Edit customer" open onCancel={onClose} onOk={() => form.submit()} confirmLoading={save.isPending} width={760} destroyOnClose>
      <Form form={form} layout="vertical" initialValues={customer} onFinish={(v) => save.mutate(v)}>
        <Row gutter={12}>
          <Col xs={24} md={16}>
            <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="customerType" label="Type">
              <Select options={options(CUSTOMER_TYPES)} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name="phone"
              label="Mobile"
              rules={[{ required: true, validator: async (_, v) => { if (!normalizePhone(v)) throw new Error('10-digit mobile number'); } }]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="email" label="Email" rules={[{ type: 'email' }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="address" label="Address">
              <Input.TextArea rows={2} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="city" label="City / town">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="district" label="District">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="pincode" label="PIN code" rules={[{ pattern: /^\d{6}$/, message: '6 digits' }]}>
              <Input maxLength={6} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="stateCode" label="State" rules={[{ required: true }]}>
              <StateSelect />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="gstin" label="GSTIN (business customers)">
              <Input style={{ textTransform: 'uppercase' }} maxLength={15} />
            </Form.Item>
          </Col>
          {solar && (
            <Col xs={24} md={12}>
              <Form.Item name={['meta', 'solar', 'ebConsumerNo']} label="EB service connection no.">
                <Input />
              </Form.Item>
            </Col>
          )}
          <Col span={24}>
            <Form.Item name="notes" label="Notes">
              <Input.TextArea rows={2} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}
