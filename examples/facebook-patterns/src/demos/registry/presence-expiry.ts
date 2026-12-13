import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'presence-expiry',
  title: 'Chấm xanh tự tắt đúng lúc',
  desc: 'Mỗi người online một hẹn giờ tới lúc vượt ngưỡng, tín hiệu phụ bật lại, bản tin cũ không kéo lùi',
  order: 187,
  load: () => import('../PresenceDemo'),
} satisfies DemoRegistration;
