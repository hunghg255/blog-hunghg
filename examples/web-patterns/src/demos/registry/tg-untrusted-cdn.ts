import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-untrusted-cdn',
  title: 'Telegram #47: Tải file từ máy chủ không tin được',
  desc: 'CDN chỉ giữ bản mã hoá, sửa một byte là lộ ngay ở đúng khúc đó',
  order: 147,
  load: () => import('../TgCdnFileDemo'),
} satisfies DemoRegistration;
