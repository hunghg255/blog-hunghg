import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'messenger-formatting',
  title: 'Định dạng tin nhắn Messenger',
  desc: 'Regex có biên cho *đậm* _nghiêng_ ~gạch~ `code`, range theo code point, lồng và cắt ngang, tách bong bóng code',
  order: 119,
  load: () => import('../MessengerFormattingDemo'),
} satisfies DemoRegistration;
