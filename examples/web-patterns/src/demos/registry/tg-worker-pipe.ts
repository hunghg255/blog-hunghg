import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-worker-pipe',
  title: 'Telegram #27: Hai worker nói chuyện thẳng với nhau',
  desc: 'Worker nối thẳng worker bằng MessageChannel',
  order: 127,
  load: () => import('../TgWorkerPipeDemo'),
} satisfies DemoRegistration;
