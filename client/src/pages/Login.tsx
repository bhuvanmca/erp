import { Card, Typography } from 'antd';
import LoginForm from '../components/LoginForm';

export default function Login() {
  return (
    <div className="login-page">
      <Card style={{ width: 380, maxWidth: '100%' }}>
        <Typography.Title level={3} style={{ marginTop: 0, marginBottom: 4 }}>
          Sign in
        </Typography.Title>
        <Typography.Paragraph type="secondary">Business management: sales, stock, purchase</Typography.Paragraph>
        <LoginForm />
      </Card>
    </div>
  );
}
