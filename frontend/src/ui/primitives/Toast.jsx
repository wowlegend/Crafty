import { forwardRef } from 'react';
import { cn } from './cn.js';

// A notice: a strip of night that fades out to its right, with its status burning at the left edge. Entry animation is the
// caller's. `display` and `pad` replace those defaults by name, since a same-property class in className would not
// reliably win.
const STATUS = { info: 'text-info', success: 'text-success', warn: 'text-warn', danger: 'text-danger' };

export const Toast = forwardRef(function Toast(
  { status = 'info', display = 'inline-flex', pad = 'pl-4 pr-8 py-2.5', className, children, ...props }, ref) {
  return (
    <div ref={ref} role={status === 'danger' || status === 'warn' ? 'alert' : 'status'}
      className={cn(display, 'notice items-center gap-2.5 font-body', STATUS[status], pad, className)} {...props}>
      {children}
    </div>
  );
});
