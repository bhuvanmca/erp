import { Button, Result } from 'antd';
import { ToolOutlined } from '@ant-design/icons';
import { useAuth } from '../auth/AuthContext';

/** Shown to everyone but super admins while maintenance mode is on. */
export default function Maintenance({ message }: { message: string }) {
  const { logout } = useAuth();
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <Result
        icon={<ToolOutlined style={{ color: '#d97706' }} />}
        title="Under maintenance"
        subTitle={message}
        extra={
          <>
            <Button type="primary" onClick={() => window.location.reload()}>
              Try again
            </Button>
            <Button onClick={() => logout()}>Sign out</Button>
          </>
        }
      />
    </div>
  );
}
