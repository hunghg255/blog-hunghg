import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'safe-uri',
  title: 'Đọc URL nghi ngờ trước',
  desc: 'Chặn javascript:, userinfo, ký tự giả "/" trong host, dấu \\ và // bị chèn tab, so với cách trình duyệt hiểu',
  order: 155,
  load: () => import('../SafeUriDemo'),
} satisfies DemoRegistration;
