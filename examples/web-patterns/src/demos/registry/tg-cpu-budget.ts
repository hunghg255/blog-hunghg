import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-cpu-budget',
  title: 'Telegram #36: Hạn mức CPU cho code không đáng tin',
  desc: 'Hạn mức CPU có ghi nợ cho widget',
  order: 136,
  load: () => import('../TgCpuBudgetDemo'),
} satisfies DemoRegistration;
