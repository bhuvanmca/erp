import { useEffect } from 'react';
import { Alert, App, Button, Form, Input, Modal, Spin, Typography } from 'antd';
import { GoogleOutlined, MailOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';

interface SendInfo {
  email: string;
  phone: string;
  whatsappPhone: string | null;
  pdfUrl: string;
  emailSubject: string;
  emailBody: string;
  whatsappText: string;
}

export type SendChannel = 'email' | 'whatsapp';
type Target = 'gmail' | 'mailapp' | 'whatsapp';

/** Mobile number as wa.me expects it (digits only, with country code); 10-digit numbers are taken as Indian. */
export function whatsappNumber(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

interface Values {
  to?: string;
  phone?: string;
  subject?: string;
  message: string;
}

function composeUrl(target: Target, v: Values): string {
  const enc = encodeURIComponent;
  if (target === 'whatsapp') return `https://wa.me/${whatsappNumber(v.phone ?? '')}?text=${enc(v.message)}`;
  if (target === 'gmail') return `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(v.to ?? '')}&su=${enc(v.subject ?? '')}&body=${enc(v.message)}`;
  // mailto wants %20 for spaces and CRLF line breaks
  return `mailto:${enc(v.to ?? '')}?subject=${enc(v.subject ?? '')}&body=${enc(v.message.replace(/\r?\n/g, '\r\n'))}`;
}

/**
 * Opens a pre-filled email (Gmail or the device's mail app) or WhatsApp chat to the lead/customer,
 * with a link to the quotation PDF. Nothing is sent by the server; staff press Send in their own app.
 */
export function SendQuotationModal({ quoteId, channel, onClose, onSent }: { quoteId: number; channel: SendChannel | null; onClose: () => void; onSent: () => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const { data: info, isLoading, error } = useQuery({
    queryKey: ['quotation', quoteId, 'send-info'],
    queryFn: async () => (await api.get<SendInfo>(`/quotations/${quoteId}/send-info`, { params: { origin: window.location.origin } })).data,
    enabled: !!channel,
    staleTime: 0,
  });

  useEffect(() => {
    if (!info || !channel) return;
    form.setFieldsValue(
      channel === 'email' ? { to: info.email, subject: info.emailSubject, message: info.emailBody } : { phone: info.phone, message: info.whatsappText },
    );
  }, [info, channel, form]);

  const record = useMutation({
    mutationFn: async (v: { channel: SendChannel; to: string }) => api.post(`/quotations/${quoteId}/shared`, v),
    onSuccess: onSent,
    onError: (e) => message.error(errorMessage(e)),
  });

  const open = async (target: Target) => {
    const v = await form.validateFields();
    const url = composeUrl(target, v);
    if (target === 'mailapp') {
      window.location.href = url; // hands over to the mail app; the page stays
    } else {
      const win = window.open(url, '_blank');
      if (win) win.opener = null;
      else window.location.href = url; // pop-up blocked: open it in this tab instead
    }
    record.mutate({ channel: channel!, to: (channel === 'email' ? v.to : v.phone) ?? '' });
    message.info('Press Send in the window that opened to deliver the message.');
    onClose();
  };

  const isEmail = channel === 'email';
  const footer = !info
    ? null
    : isEmail
      ? [
          <Button key="cancel" onClick={onClose}>Cancel</Button>,
          <Button key="app" icon={<MailOutlined />} onClick={() => open('mailapp')}>Open mail app</Button>,
          <Button key="gmail" type="primary" icon={<GoogleOutlined />} onClick={() => open('gmail')}>Open in Gmail</Button>,
        ]
      : [
          <Button key="cancel" onClick={onClose}>Cancel</Button>,
          <Button key="wa" type="primary" icon={<WhatsAppOutlined />} onClick={() => open('whatsapp')}>Open WhatsApp</Button>,
        ];

  return (
    <Modal open={!!channel} title={isEmail ? 'Send quotation by email' : 'Send quotation on WhatsApp'} onCancel={onClose} footer={footer} destroyOnHidden width={600}>
      {isLoading && <Spin />}
      {error && <Alert type="error" showIcon message={errorMessage(error)} />}
      {info && (
        <Form form={form} layout="vertical" preserve={false}>
          {isEmail ? (
            <>
              <Form.Item name="to" label="To" rules={[{ required: true, message: 'This lead has no email address. Type one here.' }, { type: 'email', message: 'Enter a valid email address' }]}>
                <Input placeholder="customer@example.com" />
              </Form.Item>
              <Form.Item name="subject" label="Subject" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
            </>
          ) : (
            <Form.Item
              name="phone"
              label="WhatsApp number"
              rules={[
                { required: true, message: 'Enter the mobile number' },
                { validator: (_, v) => (!v || whatsappNumber(v) ? Promise.resolve() : Promise.reject(new Error('Enter a 10-digit mobile number, or one with the country code'))) },
              ]}
            >
              <Input placeholder="98765 43210" />
            </Form.Item>
          )}
          <Form.Item name="message" label="Message" rules={[{ required: true }]} style={{ marginBottom: 8 }}>
            <Input.TextArea autoSize={{ minRows: 7, maxRows: 14 }} />
          </Form.Item>
          <Typography.Text type="secondary">
            {isEmail
              ? 'Opens a new email with everything filled in; press Send there. The link in the message lets the customer open the PDF without logging in.'
              : 'Opens WhatsApp with this message filled in; press Send there. The link lets the customer open the PDF without logging in.'}
          </Typography.Text>
        </Form>
      )}
    </Modal>
  );
}
