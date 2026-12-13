import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'thread-id-map',
  title: 'Id cuộc trò chuyện có kiểu và bảng hai chiều',
  desc: 'Id tạm root:, nối với id server khi có phản hồi, chuẩn hoá ở cửa vào',
  order: 241,
  load: () => import('../ThreadIdMapDemo'),
} satisfies DemoRegistration;
