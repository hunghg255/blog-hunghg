import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'scrubber-drag',
  title: 'Thanh tua video kéo được',
  desc: 'Reducer không đổi thì giữ object cũ, cache hình chữ nhật, giữ vị trí kéo khi chờ seek',
  order: 191,
  load: () => import('../ScrubberDragDemo'),
} satisfies DemoRegistration;
