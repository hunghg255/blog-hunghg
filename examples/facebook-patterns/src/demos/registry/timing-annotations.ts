import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'timing-annotations',
  title: 'Annotation có kiểu và bản rỗng',
  desc: 'Chuỗi, tập, vector, số; hook trước khi gửi; phép đo không được lấy mẫu dùng bản rỗng cùng giao diện',
  order: 184,
  load: () => import('../TimingAnnotationsDemo'),
} satisfies DemoRegistration;
