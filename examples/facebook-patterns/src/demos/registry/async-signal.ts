import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'async-signal',
  title: 'Tín hiệu bằng ảnh không giữ load',
  desc: 'Gắn dữ liệu vào ảnh, chỉ tải sau sự kiện load hoặc qua iframe ẩn, báo kết quả đúng một lần',
  order: 203,
  load: () => import('../AsyncSignalDemo'),
} satisfies DemoRegistration;
