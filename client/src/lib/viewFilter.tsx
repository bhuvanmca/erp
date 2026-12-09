import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Select } from 'antd';
import { useAuth } from '../auth/AuthContext';

/*
 * Year and customer-type filters chosen in the app header. They narrow the dashboard and the
 * sales lists (leads, archive, quotations, orders, execution). Kept in localStorage so the choice
 * survives a reload. The year is an Indian financial year, April to March, identified by its start
 * year (2026 = FY 2026-27), matching the "26-27" in document numbers.
 */

export const VIEW_CUSTOMER_TYPES = [
  { value: 'RESIDENTIAL', label: 'Residential' },
  { value: 'COMMERCIAL', label: 'Commercial' },
  { value: 'INDUSTRIAL', label: 'Industrial' },
];

const KEY = 'erp.viewFilter';
const currentFy = () => {
  const d = new Date();
  return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
};
export const fyText = (fy: number) => `FY ${fy}-${String((fy + 1) % 100).padStart(2, '0')}`;

interface ViewFilter {
  fy: number | null;
  customerType: string | null;
}

interface Ctx extends ViewFilter {
  set: (v: Partial<ViewFilter>) => void;
  /** Query params to send with a request; also used in query keys so data refetches on change. */
  params: { fy?: number; customerType?: string };
}

const ViewFilterContext = createContext<Ctx | null>(null);

function load(): ViewFilter {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      fy: Number.isInteger(v.fy) ? v.fy : null,
      customerType: VIEW_CUSTOMER_TYPES.some((t) => t.value === v.customerType) ? v.customerType : null,
    };
  } catch {
    return { fy: null, customerType: null };
  }
}

export function ViewFilterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ViewFilter>(load);
  const value = useMemo<Ctx>(
    () => ({
      ...state,
      set: (v) =>
        setState((s) => {
          const next = { ...s, ...v };
          localStorage.setItem(KEY, JSON.stringify(next));
          return next;
        }),
      params: { fy: state.fy ?? undefined, customerType: state.customerType ?? undefined },
    }),
    [state],
  );
  return <ViewFilterContext.Provider value={value}>{children}</ViewFilterContext.Provider>;
}

export function useViewFilter() {
  const ctx = useContext(ViewFilterContext);
  if (!ctx) throw new Error('useViewFilter must be used inside ViewFilterProvider');
  return ctx;
}

/** The two header dropdowns: year (left), then customer type. */
export function ViewFilterBar() {
  const { fy, customerType, set } = useViewFilter();
  const { settings } = useAuth();
  const now = currentFy();
  // Years chosen by a super admin (Super admin → Financial years); otherwise this year and the five before.
  const chosen = settings?.financialYears as number[] | undefined;
  const years = chosen?.length ? [...chosen].sort((a, b) => b - a) : Array.from({ length: 6 }, (_, i) => now - i);
  if (fy != null && !years.includes(fy)) years.push(fy); // keep a stored choice visible even if it was removed
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Select
        aria-label="Financial year"
        style={{ width: 140 }}
        value={fy ?? 'ALL'}
        onChange={(v) => set({ fy: v === 'ALL' ? null : Number(v) })}
        options={[{ value: 'ALL', label: 'All years' }, ...years.map((y) => ({ value: y, label: fyText(y) }))]}
      />
      <Select
        aria-label="Customer type"
        style={{ width: 150 }}
        value={customerType ?? 'ALL'}
        onChange={(v) => set({ customerType: v === 'ALL' ? null : v })}
        options={[{ value: 'ALL', label: 'All types' }, ...VIEW_CUSTOMER_TYPES]}
      />
    </div>
  );
}

/** Sends a paged list back to page 1 when the header filters change. */
export function useFilterPageReset(setPage: (p: number) => void) {
  const { fy, customerType } = useViewFilter();
  useEffect(() => setPage(1), [fy, customerType, setPage]);
}
