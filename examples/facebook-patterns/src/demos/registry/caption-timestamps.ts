import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'caption-timestamps',
  title: 'Mốc thời gian phụ đề',
  desc: 'Không đi qua Date, không mất giờ, đọc .5 là 500 ms',
  order: 288,
  load: () => import('../CaptionTimeDemo'),
} satisfies DemoRegistration;
