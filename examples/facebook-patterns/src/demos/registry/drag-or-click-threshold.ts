import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'drag-or-click-threshold',
  title: 'Kéo hay bấm theo ngưỡng',
  desc: 'Nhích dưới ngưỡng vẫn là click, từ chối kéo thì không hỏi lại',
  order: 284,
  load: () => import('../DragClickDemo'),
} satisfies DemoRegistration;
