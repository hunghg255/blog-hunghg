import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'gl-canvas-pool',
  title: 'Pool canvas WebGL có giới hạn',
  desc: 'Lấy lại canvas cũ nhất, beforeLost, FIFO hay LRU',
  order: 266,
  load: () => import('../GlCanvasPoolDemo'),
} satisfies DemoRegistration;
