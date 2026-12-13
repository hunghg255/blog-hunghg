import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'selector-layer',
  title: 'Dropdown thoát khỏi khung cuộn',
  desc: 'Thay bằng div giữ chỗ, chuyển menu ra lớp nổi, phản chiếu sang select ẩn để form vẫn gửi đúng',
  order: 230,
  load: () => import('../SelectorLayerDemo'),
} satisfies DemoRegistration;
