import type { ThemeConfig } from 'antd';

/** Purple accent and a near-black sidebar, so the portal is never mistaken for the ERP. */
export const PORTAL_THEME: ThemeConfig = {
  token: { colorPrimary: '#6d4aff' },
  components: {
    Layout: { siderBg: '#120d24', triggerBg: '#1c1536' },
    Menu: { darkItemBg: '#120d24', darkSubMenuItemBg: '#0d0a1b', darkItemSelectedBg: '#6d4aff' },
  },
};
