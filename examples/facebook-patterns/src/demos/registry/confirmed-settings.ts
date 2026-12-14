import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'confirmed-settings',
  title: 'Cài đặt lạc quan có bản đã xác nhận',
  desc: 'Đổi ngay trên giao diện, gửi lần lượt, lỗi thì quay về bản máy chủ đã xác nhận',
  order: 178,
  load: () => import('../ConfirmedSettingsDemo'),
} satisfies DemoRegistration;
