import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-srp-password',
  title: 'Telegram #45: Chứng minh biết mật khẩu',
  desc: 'Đăng nhập mà mật khẩu không bao giờ rời máy, chạy thật với số 2048 bit',
  order: 145,
  load: () => import('../TgSrpDemo'),
} satisfies DemoRegistration;
