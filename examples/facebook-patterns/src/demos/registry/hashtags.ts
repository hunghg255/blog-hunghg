import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'hashtags',
  title: 'Hashtag nhiều ngôn ngữ',
  desc: 'Bắt #ĐàLạt và ＃全角, bỏ a#b và &#39;; so với dải ký tự gốc bị lỗi fromCharCode',
  order: 135,
  load: () => import('../HashtagDemo'),
} satisfies DemoRegistration;
