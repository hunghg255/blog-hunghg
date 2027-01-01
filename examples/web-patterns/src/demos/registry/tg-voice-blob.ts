import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-voice-blob',
  title: 'Telegram #60: Đốm sáng theo giọng nói',
  desc: 'Đường cong khép kín méo dần theo âm lượng',
  order: 160,
  load: () => import('../TgVoiceBlobDemo'),
} satisfies DemoRegistration;
