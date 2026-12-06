/** Display labels and tag colours for server enums. */
const titleCase = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const label = (v?: string | null) => (v ? (LABELS[v] ?? titleCase(v)) : '');

const LABELS: Record<string, string> = {
  ON_GRID: 'On-grid',
  OFF_GRID: 'Off-grid',
  WALK_IN: 'Walk-in',
  RCC: 'RCC roof',
  BOS: 'Balance of system',
  CALL_BACK: 'Call back later',
};

export const STATUS_COLORS: Record<string, string> = {
  NEW: 'blue',
  CONTACTED: 'cyan',
  QUALIFIED: 'geekblue',
  QUOTED: 'purple',
  WON: 'green',
  LOST: 'red',
  DRAFT: 'default',
  SENT: 'blue',
  APPROVED: 'green',
  REJECTED: 'red',
  EXPIRED: 'orange',
  CONVERTED: 'purple',
  CONFIRMED: 'blue',
  IN_PROGRESS: 'gold',
  COMPLETED: 'green',
  CANCELLED: 'red',
  ORDERED: 'blue',
  PARTIAL: 'gold',
  RECEIVED: 'green',
  IN_STOCK: 'green',
  ISSUED: 'blue',
  INSTALLED: 'purple',
  RETURNED: 'orange',
  DEFECTIVE: 'red',
  RECEIPT: 'green',
  ISSUE: 'blue',
  ADJUSTMENT: 'orange',
  TRANSFER_IN: 'cyan',
  TRANSFER_OUT: 'geekblue',
  RETURN: 'purple',
  ANSWERED: 'green',
  NOT_ANSWERED: 'orange',
  NOT_REACHABLE: 'red',
  CALL_BACK: 'blue',
  PLANNED: 'blue',
  DONE: 'green',
  REQUESTED: 'default',
  DELIVERED: 'green',
  ACTIVE: 'green',
};

export const options = (values: string[]) => values.map((v) => ({ value: v, label: label(v) }));

export const LEAD_SOURCES = ['WALK_IN', 'REFERRAL', 'WEBSITE', 'SOCIAL_MEDIA', 'PHONE_CALL', 'CAMPAIGN', 'DEALER', 'OTHER'];
export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'QUOTED', 'WON', 'LOST'];
export const CALL_OUTCOMES = ['ANSWERED', 'NOT_ANSWERED', 'NOT_REACHABLE', 'CALL_BACK'];
export const LOST_REASONS = ['Not interested', 'Price too high', 'Chose a competitor', 'Not reachable', 'Postponed / not now', 'No suitable roof'];
export const CUSTOMER_TYPES = ['RESIDENTIAL', 'COMMERCIAL', 'INDUSTRIAL', 'AGRICULTURAL', 'INSTITUTIONAL', 'GOVERNMENT'];
export const QUOTE_STATUSES = ['DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'EXPIRED', 'CONVERTED'];
export const ORDER_STATUSES = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
export const EXEC_STATUSES = ['PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED'];
export const MATERIAL_ORDER_STATUSES = ['REQUESTED', 'ORDERED', 'DELIVERED', 'CANCELLED'];
export const DATA_DOCUMENTS = ['EB bill', 'ID proof (Aadhaar)', 'Address proof', 'Bank passbook', 'Property tax receipt', 'Site photos', 'Roof measurements'];
export const PO_STATUSES = ['DRAFT', 'ORDERED', 'PARTIAL', 'RECEIVED', 'CANCELLED'];
export const UNITS = ['Nos', 'Set', 'Pcs', 'kW', 'Mtr', 'Kg', 'Ltr', 'Box', 'Job'];
export const GST_RATES = [0, 5, 12, 18, 28, 40];
