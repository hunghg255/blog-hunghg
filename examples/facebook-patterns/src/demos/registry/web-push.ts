import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'web-push',
  title: 'Đăng ký Web Push',
  desc: 'Xin quyền và subscribe cùng lúc, đồng bộ khi tải trang, chặn đăng ký trùng, chuyển cú click thông báo về tab đang mở',
  order: 147,
  load: () => import('../WebPushDemo'),
} satisfies DemoRegistration;
