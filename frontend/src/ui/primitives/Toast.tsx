import type { ReactNode } from 'react';
import { cn } from './cn.ts';

const STATUS = { info: 'text-info', success: 'text-success', warn: 'text-warn', danger: 'text-danger' };
export type ToastStatus = keyof typeof STATUS;

/** A notice: a strip of night that fades out to its right, its status burning at the left edge. */
export const Toast = ({ status, children }: { status: ToastStatus; children: ReactNode }) => (
  <div role={status === 'danger' || status === 'warn' ? 'alert' : 'status'} className={cn('flex notice items-center gap-2.5 font-body', STATUS[status])}>{children}</div>
);
