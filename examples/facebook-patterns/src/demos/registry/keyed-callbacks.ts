import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'keyed-callbacks',
  title: 'Kho dữ liệu theo khoá, chạy khi đủ',
  desc: 'Đăng ký chạy khi có đủ khoá, gom khoá thiếu vào một yêu cầu, id 0 là đã chạy ngay',
  order: 202,
  load: () => import('../KeyedCallbacksDemo'),
} satisfies DemoRegistration;
