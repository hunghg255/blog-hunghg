import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'sound-tab-dedupe',
  title: 'Âm báo chỉ kêu một lần dù mở nhiều tab',
  desc: 'Các tab chung một danh sách khoá vừa phát trong localStorage, khoá theo giây hoặc theo id, và chỗ hở khi các tab đọc cùng lúc',
  order: 164,
  load: () => import('../SoundTabDedupeDemo'),
} satisfies DemoRegistration;
