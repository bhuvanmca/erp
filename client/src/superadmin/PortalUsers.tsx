import { App, Button, Popconfirm, Tag, Tooltip } from 'antd';
import { EyeOutlined, LogoutOutlined, SafetyOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { VIEW_AS_HANDOFF, useAuth } from '../auth/AuthContext';
import Users from '../pages/admin/Users';

const isSuper = (u: any, roles: any[] | undefined) => {
  const perms: string[] = roles?.find((r) => r.id === u.roleId)?.permissions ?? [];
  return perms.includes('*') || perms.includes('system:admin');
};

/** The Users page with the portal's security tools: two-step status, sign out everywhere, reset two-step, view as. */
export default function PortalUsers() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { user: me } = useAuth();
  const sec = useQuery({ queryKey: ['/admin/users-security'], queryFn: async () => (await api.get('/admin/users-security')).data as Record<number, { twoFactor: boolean }> });
  const roles = useQuery({ queryKey: ['roles'], queryFn: async () => (await api.get('/roles')).data as any[] });

  const signOut = useMutation({
    mutationFn: async (u: any) => api.post(`/admin/users/${u.id}/sign-out`),
    onSuccess: (_, u) => message.success(`${u.name} will be signed out on every device within 15 minutes`),
    onError: (e) => message.error(errorMessage(e)),
  });
  const reset2fa = useMutation({
    mutationFn: async (u: any) => api.post(`/admin/users/${u.id}/reset-2fa`),
    onSuccess: (_, u) => {
      message.success(`Two-step verification is off for ${u.name}; they can set it up again`);
      qc.invalidateQueries({ queryKey: ['/admin/users-security'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });
  const viewAs = useMutation({
    mutationFn: async (u: any) => (await api.post(`/admin/impersonate/${u.id}`)).data,
    onSuccess: (session) => {
      localStorage.setItem(VIEW_AS_HANDOFF, JSON.stringify(session));
      window.open('/?viewAs=1', '_blank');
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <Users
        extraColumns={[{ title: 'Two-step', render: (u) => (sec.data?.[u.id]?.twoFactor ? <Tag color="green">On</Tag> : <Tag>Off</Tag>) }]}
        extraActions={(u) => (
          <>
            {u.active && !isSuper(u, roles.data) && (
              <Tooltip title="Open the ERP in a new tab as this user, read-only, for 30 minutes">
                <Button size="small" icon={<EyeOutlined />} loading={viewAs.isPending && viewAs.variables?.id === u.id} onClick={() => viewAs.mutate(u)}>
                  View as
                </Button>
              </Tooltip>
            )}
            {u.id !== me?.id && (
              <Popconfirm title={`Sign ${u.name} out on every device?`} onConfirm={() => signOut.mutate(u)}>
                <Button size="small" icon={<LogoutOutlined />}>Sign out</Button>
              </Popconfirm>
            )}
            {sec.data?.[u.id]?.twoFactor && u.id !== me?.id && (
              <Popconfirm title={`Turn off two-step verification for ${u.name}?`} description="Use when they have lost their phone." onConfirm={() => reset2fa.mutate(u)}>
                <Button size="small" icon={<SafetyOutlined />}>Reset 2-step</Button>
              </Popconfirm>
            )}
          </>
        )}
      />
    </>
  );
}
