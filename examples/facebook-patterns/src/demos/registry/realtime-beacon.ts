import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'realtime-beacon',
  title: 'Beacon kiểm tra kênh realtime',
  desc: 'Máy trạng thái đăng ký, tự gửi tin và đo vòng về, mỗi kiểu lỗi một mã',
  order: 195,
  load: () => import('../RealtimeBeaconDemo'),
} satisfies DemoRegistration;
