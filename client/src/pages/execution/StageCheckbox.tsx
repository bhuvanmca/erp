import { App, Checkbox, Tooltip } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { date } from '../../lib/format';

/** Execution stages in the order the work happens. Keys match the server's stage paths. */
export const STAGES: { stage: string; label: string }[] = [
  { stage: 'site-visits', label: 'Site visit' },
  { stage: 'data-collections', label: 'Data collection' },
  { stage: 'material-orders', label: 'Material order' },
  { stage: 'installations', label: 'Installation' },
  { stage: 'post-installations', label: 'Post installation' },
  { stage: 'warranties', label: 'Warranty details' },
];

/** Stage key → the date it was ticked, or null while not done. */
export type StageMap = Record<string, string | null>;

/** One stage's tick box for one sales order; saves as soon as it is ticked or unticked. */
export function StageCheckbox({ orderId, stage, doneAt, editable }: { orderId: number; stage: string; doneAt: string | null | undefined; editable: boolean }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const tick = useMutation({
    mutationFn: async (done: boolean) => api.put(`/execution/orders/${orderId}/stages/${stage}`, { done }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['/execution'] }),
    onError: (e) => message.error(errorMessage(e)),
  });
  const box = <Checkbox checked={!!doneAt} disabled={!editable || tick.isPending} onChange={(e) => tick.mutate(e.target.checked)} />;
  return doneAt ? <Tooltip title={`Done on ${date(doneAt)}`}>{box}</Tooltip> : box;
}
