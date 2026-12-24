// The news: the newest few notices (ui/notifications.ts), at the left edge.
import React from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { useT } from '../../i18n/i18n.ts';
import { Icon, Toast } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import type { ToastStatus } from '../primitives/Toast.tsx';
import type { NoticeKind } from '../../store/gameState.ts';
import { useShownNotices } from '../useNotices.ts';
import { notificationText, type Notification } from '../notifications.ts';

const STATUS: Record<NoticeKind, ToastStatus> = { quest: 'success', achievement: 'success', reward: 'success', success: 'success', loot: 'info', info: 'info', warn: 'warn', warning: 'warn', danger: 'danger' };
const ICON: Record<NoticeKind, IconName> = { achievement: 'trophy', quest: 'check', reward: 'gift', loot: 'gift', warn: 'warning', warning: 'warning', danger: 'skull', success: 'check', info: 'sparkles' };

export const NotificationStack = React.memo(({ notifications, max = 4 }: { notifications: readonly (Notification & { id: number | string })[]; max?: number }) => {
  const t = useT();
  return (
    <div data-testid="notification-stack" className="news">
      <AnimatePresence mode="popLayout">
        {notifications.slice(-max).map((n) => (
          <m.div key={n.id} layout="position" data-testid="notification" data-notification-key={n.key || ''} data-notification-id={n.id}
            initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}>
            <Toast status={STATUS[n.type] || 'info'}>
              <Icon name={ICON[n.type] || 'sparkles'} size={20} />
              <span>{notificationText(n, t)}</span>
            </Toast>
          </m.div>
        ))}
      </AnimatePresence>
    </div>
  );
});

export const News = ({ max }: { max: number }) => <NotificationStack notifications={useShownNotices((s) => s.notices)} max={max} />;
