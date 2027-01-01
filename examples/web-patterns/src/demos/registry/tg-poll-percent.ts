import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-poll-percent',
  title: 'Telegram #57: Làm tròn phần trăm bình chọn',
  desc: 'Ba cách làm tròn cạnh nhau, và cách không để phiếu hoà bị lệch',
  order: 157,
  load: () => import('../TgPollPercentDemo'),
} satisfies DemoRegistration;
