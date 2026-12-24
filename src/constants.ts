import { Category, CurrencyCode, PaymentMethod, SubscriptionTemplate } from './types';

export const CURRENCY_META: Record<CurrencyCode, { symbol: string; label: string; flag: string }> = {
  CNY: { symbol: '¥', label: '人民币 CNY', flag: '🇨🇳' },
  USD: { symbol: '$', label: '美元 USD', flag: '🇺🇸' },
  HKD: { symbol: 'HK$', label: '港币 HKD', flag: '🇭🇰' },
  EUR: { symbol: '€', label: '欧元 EUR', flag: '🇪🇺' },
  JPY: { symbol: 'JP¥', label: '日元 JPY', flag: '🇯🇵' },
  GBP: { symbol: '£', label: '英镑 GBP', flag: '🇬🇧' },
};

export const DEFAULT_RATES_TO_CNY: Record<CurrencyCode, number> = {
  CNY: 1,
  USD: 7.25,
  HKD: 0.93,
  EUR: 7.82,
  JPY: 0.048,
  GBP: 9.18,
};

export const DEFAULT_CATEGORIES: Category[] = [
  // Expenses
  { id: 'exp_breakfast', name: '早餐', type: 'expense', icon: 'Croissant', color: '#E59F87', isSystem: true },
  { id: 'exp_lunch', name: '午餐', type: 'expense', icon: 'Utensils', color: '#DF826C', isSystem: true },
  { id: 'exp_dinner', name: '晚餐', type: 'expense', icon: 'Soup', color: '#C97B63', isSystem: true },
  { id: 'exp_snack', name: '饮品零食', type: 'expense', icon: 'Coffee', color: '#C59B76', isSystem: true },
  { id: 'exp_fruit', name: '买菜水果', type: 'expense', icon: 'Apple', color: '#8AB089', isSystem: true },
  { id: 'exp_daily', name: '日用百货', type: 'expense', icon: 'ShoppingBag', color: '#7CA396', isSystem: true },
  { id: 'exp_transport', name: '交通出行', type: 'expense', icon: 'TrainFront', color: '#7B9EC2', isSystem: true },
  { id: 'exp_clothing', name: '服饰美容', type: 'expense', icon: 'Shirt', color: '#CA93AC', isSystem: true },
  { id: 'exp_entertainment', name: '休闲娱乐', type: 'expense', icon: 'Gamepad2', color: '#9D8EC4', isSystem: true },
  { id: 'exp_digital', name: '数码电器', type: 'expense', icon: 'Smartphone', color: '#758EB7', isSystem: true },
  { id: 'exp_housing', name: '居住水电', type: 'expense', icon: 'Home', color: '#79A7AC', isSystem: true },
  { id: 'exp_medical', name: '医疗健康', type: 'expense', icon: 'HeartPulse', color: '#78B0A0', isSystem: true },
  { id: 'exp_social', name: '人情社交', type: 'expense', icon: 'Gift', color: '#D28A98', isSystem: true },
  { id: 'exp_study', name: '学习办公', type: 'expense', icon: 'BookOpen', color: '#8393B3', isSystem: true },
  { id: 'exp_fitness', name: '运动健身', type: 'expense', icon: 'Dumbbell', color: '#95AD74', isSystem: true },
  { id: 'exp_subscription', name: '订阅扣费', type: 'expense', icon: 'Repeat', color: '#6E7FE0', isSystem: true },
  { id: 'exp_other', name: '其他花销', type: 'expense', icon: 'MoreHorizontal', color: '#98A0AE', isSystem: true },

  // Income
  { id: 'inc_salary', name: '工资薪水', type: 'income', icon: 'Wallet', color: '#68A387', isSystem: true },
  { id: 'inc_allowance', name: '生活费', type: 'income', icon: 'Coins', color: '#739FB2', isSystem: true },
  { id: 'inc_parttime', name: '兼职副业', type: 'income', icon: 'Briefcase', color: '#8EA571', isSystem: true },
  { id: 'inc_refund', name: '退款报销', type: 'income', icon: 'RotateCcw', color: '#8598C2', isSystem: true },
  { id: 'inc_redpacket', name: '红包礼金', type: 'income', icon: 'Sparkles', color: '#D28686', isSystem: true },
  { id: 'inc_other', name: '其他收入', type: 'income', icon: 'PlusCircle', color: '#969FAD', isSystem: true },
];

export const DEFAULT_PAYMENT_METHODS: PaymentMethod[] = [
  { id: 'pm_wechat', name: '微信支付', color: '#58A878' },
  { id: 'pm_alipay', name: '支付宝', color: '#5B8FD9' },
  { id: 'pm_campus', name: '川大一卡通', color: '#C96F6F' },
  { id: 'pm_bank', name: '储蓄卡', color: '#7D8DA6' },
  { id: 'pm_visa', name: 'Visa外币卡', color: '#6E7AE2' },
  { id: 'pm_credit', name: '信用卡', color: '#C98474' },
  { id: 'pm_cash', name: '现金', color: '#B59B6D' },
];

export const SUBSCRIPTION_TEMPLATES: SubscriptionTemplate[] = [
  {
    name: '川大校园网（按量）',
    icon: 'Wifi',
    color: '#5B8FD9',
    billingMode: 'variable',
    defaultAmount: 0,
    currency: 'CNY',
    cycle: 'monthly',
    note: '超出免费时长按 0.2元/小时 结算',
    portalUrl: 'https://serv.scu.edu.cn/',
    freeQuota: 90,
    unitPrice: 0.2,
    unitName: '小时',
  },
  {
    name: '寝室水电费（按量）',
    icon: 'Zap',
    color: '#D69467',
    billingMode: 'variable',
    defaultAmount: 0,
    currency: 'CNY',
    cycle: 'monthly',
    note: '每月按寝室实际摊销电费/水费结算',
    freeQuota: 0,
    unitPrice: 0.55,
    unitName: '度',
  },
  { name: 'Gemini Pro', icon: 'Sparkles', color: '#687CE8', billingMode: 'fixed', defaultAmount: 19.99, currency: 'USD', cycle: 'monthly', note: 'Google AI 订阅' },
  { name: 'ChatGPT Plus', icon: 'Bot', color: '#5E9E8B', billingMode: 'fixed', defaultAmount: 20, currency: 'USD', cycle: 'monthly', note: 'OpenAI 会员' },
  { name: 'Claude Pro', icon: 'Cpu', color: '#C98769', billingMode: 'fixed', defaultAmount: 20, currency: 'USD', cycle: 'monthly', note: 'Anthropic AI' },
  { name: '手机话费套餐', icon: 'Smartphone', color: '#6AA59A', billingMode: 'fixed', defaultAmount: 39, currency: 'CNY', cycle: 'monthly', note: '每月固定月租' },
  { name: 'B站大会员', icon: 'Tv', color: '#DB869C', billingMode: 'fixed', defaultAmount: 108, currency: 'CNY', cycle: 'yearly', note: '年度大会员' },
  { name: '网易云黑胶VIP', icon: 'Music', color: '#CF7474', billingMode: 'fixed', defaultAmount: 15, currency: 'CNY', cycle: 'monthly', note: '音乐连续包月' },
  { name: 'iCloud+ 200GB', icon: 'Cloud', color: '#6C98C9', billingMode: 'fixed', defaultAmount: 21, currency: 'CNY', cycle: 'monthly', note: '苹果云空间' },
  { name: '腾讯视频VIP', icon: 'Film', color: '#D69467', billingMode: 'fixed', defaultAmount: 25, currency: 'CNY', cycle: 'monthly', note: '影视会员' },
  { name: '百度网盘SVIP', icon: 'HardDrive', color: '#6A89CC', billingMode: 'fixed', defaultAmount: 198, currency: 'CNY', cycle: 'yearly', note: '网盘年卡' },
  { name: 'GitHub Copilot', icon: 'Code2', color: '#6E7A94', billingMode: 'fixed', defaultAmount: 10, currency: 'USD', cycle: 'monthly', note: '代码助手' },
];

export const MORANDI_PALETTE = [
  '#E59F87', '#DF826C', '#C97B63', '#C59B76', '#8AB089',
  '#7CA396', '#7B9EC2', '#6E7FE0', '#9D8EC4', '#CA93AC',
  '#D28A98', '#79A7AC', '#8393B3', '#95AD74', '#98A0AE',
];

export const SELECTABLE_ICONS = [
  'Croissant', 'Utensils', 'Soup', 'Coffee', 'Apple',
  'ShoppingBag', 'TrainFront', 'Shirt', 'Gamepad2', 'Smartphone',
  'Home', 'HeartPulse', 'Gift', 'BookOpen', 'Dumbbell',
  'Repeat', 'Sparkles', 'Bot', 'Cpu', 'Tv',
  'Music', 'Cloud', 'Film', 'HardDrive', 'Code2',
  'Wifi', 'Zap', 'PiggyBank', 'Wallet', 'Coins',
  'Briefcase', 'RotateCcw', 'PlusCircle', 'MoreHorizontal', 'Plane', 'Cat', 'Scissors'
];
