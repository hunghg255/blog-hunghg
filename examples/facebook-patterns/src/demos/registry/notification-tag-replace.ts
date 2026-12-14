import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'notification-tag-replace',
  title: 'Thông báo desktop thay nhau theo tag',
  desc: 'Sự kiện close của thông báo cũ tới sau và xoá mất mục của thông báo mới, nên không gỡ được thông báo đang hiện',
  order: 317,
  load: () => import('../NotificationTagsDemo'),
} satisfies DemoRegistration;
