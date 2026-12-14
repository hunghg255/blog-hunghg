import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'selection-offsets',
  title: 'Vùng chọn thành số ký tự',
  desc: 'Đổi nút + offset của trình duyệt thành vị trí ký tự trong ô và ngược lại, giữ hướng chọn',
  order: 201,
  load: () => import('../SelectionOffsetsDemo'),
} satisfies DemoRegistration;
