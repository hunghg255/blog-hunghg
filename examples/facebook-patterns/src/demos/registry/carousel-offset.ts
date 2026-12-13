import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'carousel-offset',
  title: 'Carousel căn giữa mà không hở mép',
  desc: 'Độ dịch = −min(dịch tối đa, vị trí thẻ − khoảng chừa); căn đầu cuối, mũi tên tiếp, RTL và nhớ kích thước đã đo',
  order: 159,
  load: () => import('../CarouselOffsetDemo'),
} satisfies DemoRegistration;
