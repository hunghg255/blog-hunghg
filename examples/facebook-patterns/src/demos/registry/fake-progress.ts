import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'fake-progress',
  title: 'Thanh tiến trình giả và dung lượng tệp',
  desc: 'Đường cong 0,98 nhân (1 trừ e mũ âm), bước ngẫu nhiên, và ba chỗ gãy của formatFileSize',
  order: 144,
  load: () => import('../FakeProgressDemo'),
} satisfies DemoRegistration;
