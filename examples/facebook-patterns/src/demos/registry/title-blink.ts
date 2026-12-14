import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'title-blink',
  title: 'Nhấp nháy tiêu đề tab',
  desc: 'Hàng đợi tiêu đề xoay vòng, huy hiệu số tin, tắt nhấp nháy ở mọi tab khi đọc ở một tab',
  order: 198,
  load: () => import('../TitleBlinkDemo'),
} satisfies DemoRegistration;
