import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'audio-arbiter',
  title: 'Điều phối âm thanh: nhiều video, một tiếng',
  desc: 'Lý do tắt tiếng có độ ưu tiên, autoplay không giành tiếng của người dùng, chỉ trả lại tiếng mình đã tắt, nhớ lựa chọn cho video sau, một AudioContext chung',
  order: 108,
  load: () => import('../AudioArbiterDemo'),
} satisfies DemoRegistration;
