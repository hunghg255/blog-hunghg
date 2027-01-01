import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-canvas-window',
  title: 'Telegram #42: Một canvas ba màn hình cho danh sách vô tận',
  desc: 'Canvas ba màn hình tự dời theo cuộn',
  order: 142,
  load: () => import('../TgCanvasWindowDemo'),
} satisfies DemoRegistration;
