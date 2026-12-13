import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'notification-gate',
  title: 'Chuỗi cổng chặn thông báo tin nhắn',
  desc: 'Không làm phiền, tắt tiếng, #quiet, tối đa 3 thông báo mỗi cuộc trò chuyện',
  order: 237,
  load: () => import('../NotificationGateDemo'),
} satisfies DemoRegistration;
