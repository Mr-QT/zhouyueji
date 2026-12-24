import { BalanceAccount, Category, CurrencyCode, PaymentMethod, SubscriptionTemplate } from './types';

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
  // Expenses (with 洗浴热水 defaulting to 校园卡)
  { id: 'exp_breakfast', name: '早餐', type: 'expense', icon: 'Croissant', color: '#E59F87', isSystem: true },
  { id: 'exp_lunch', name: '午餐', type: 'expense', icon: 'Utensils', color: '#DF826C', isSystem: true },
  { id: 'exp_dinner', name: '晚餐', type: 'expense', icon: 'Soup', color: '#C97B63', isSystem: true },
  { id: 'exp_snack', name: '饮品零食', type: 'expense', icon: 'Coffee', color: '#C59B76', isSystem: true },
  { id: 'exp_fruit', name: '买菜水果', type: 'expense', icon: 'Apple', color: '#8AB089', isSystem: true },
  { id: 'exp_hotwater', name: '洗浴热水', type: 'expense', icon: 'Droplets', color: '#68A4B8', isSystem: true, defaultChannelId: 'pm_bal_campus' },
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

export const DEFAULT_BALANCE_ACCOUNTS: BalanceAccount[] = [
  {
    id: 'bal_campus',
    name: '校园卡',
    icon: 'CreditCard',
    color: '#D67B6E',
    currency: 'CNY',
    balance: 0,
    pinnedTopLevel: true,
    provider: 'standard',
    logs: [],
  },
  {
    id: 'bal_jp_node',
    name: '云服务器余额',
    icon: 'Server',
    color: '#6E7FE0',
    currency: 'USD',
    balance: 0,
    pinnedTopLevel: false,
    provider: 'standard',
    logs: [],
  },
  {
    id: 'bal_deepseek',
    name: 'DeepSeek API 余额',
    icon: 'Bot',
    color: '#4F7CAC',
    currency: 'CNY',
    balance: 0,
    pinnedTopLevel: false,
    provider: 'deepseek_api',
    logs: [],
  },
  {
    id: 'bal_scu_net',
    name: '校园网账户余额',
    icon: 'Wifi',
    color: '#5B8FD9',
    currency: 'CNY',
    balance: 0,
    pinnedTopLevel: false,
    provider: 'scu_net',
    logs: [],
  },
  {
    id: 'bal_dorm_elec',
    name: '寝室电费余额',
    icon: 'Zap',
    color: '#D69467',
    currency: 'CNY',
    balance: 0,
    pinnedTopLevel: false,
    provider: 'standard',
    logs: [],
  },
];

/**
 * Direct payment methods (exact user-confirmed list: 微信支付、支付宝、银行卡、Visa、万事达、花呗/信用付、现金)
 * Note: Balance accounts also expose linked payment channels (`pm_bal_<id>`) automatically!
 */
export const DEFAULT_DIRECT_PAYMENT_METHODS: PaymentMethod[] = [
  { id: 'pm_wechat', name: '微信支付', color: '#58A878', icon: 'Wallet' },
  { id: 'pm_alipay', name: '支付宝', color: '#5B8FD9', icon: 'Smartphone' },
  { id: 'pm_bank', name: '银行卡', color: '#6D83A6', icon: 'CreditCard' },
  { id: 'pm_visa', name: 'Visa', color: '#5A6AE0', icon: 'Globe' },
  { id: 'pm_mastercard', name: '万事达', color: '#D48359', icon: 'CreditCard' },
  { id: 'pm_huabei', name: '花呗 / 信用付', color: '#64A0C8', icon: 'Sparkles' },
  { id: 'pm_cash', name: '现金', color: '#B59B6D', icon: 'Coins' },
];

export const SUBSCRIPTION_TEMPLATES: SubscriptionTemplate[] = [
  {
    name: '海外云服务器 ($6/月)',
    icon: 'Server',
    color: '#6E7FE0',
    billingMode: 'fixed',
    defaultAmount: 6,
    currency: 'USD',
    cycle: 'monthly',
    note: '从云服务器预充值余额自动扣款',
    defaultPaymentMethodId: 'pm_bal_jp_node',
  },
  {
    name: '川大校园网（按量）',
    icon: 'Wifi',
    color: '#5B8FD9',
    billingMode: 'variable',
    defaultAmount: 0,
    currency: 'CNY',
    cycle: 'monthly',
    note: '超出免费时长按 0.2元/小时 结算',
    defaultPaymentMethodId: 'pm_bal_scu_net',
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
    note: '每月按寝室实际电费/水费结算',
    defaultPaymentMethodId: 'pm_bal_dorm_elec',
    freeQuota: 0,
    unitPrice: 0.55,
    unitName: '度',
  },
  {
    name: 'Gemini Pro',
    icon: 'Sparkles',
    color: '#687CE8',
    billingMode: 'fixed',
    defaultAmount: 19.99,
    currency: 'USD',
    cycle: 'monthly',
    note: 'Google AI 订阅',
    defaultPaymentMethodId: 'pm_visa',
  },
  {
    name: 'ChatGPT Plus',
    icon: 'Bot',
    color: '#5E9E8B',
    billingMode: 'fixed',
    defaultAmount: 20,
    currency: 'USD',
    cycle: 'monthly',
    note: 'OpenAI 会员',
    defaultPaymentMethodId: 'pm_visa',
  },
  {
    name: '手机话费套餐',
    icon: 'Smartphone',
    color: '#6AA59A',
    billingMode: 'fixed',
    defaultAmount: 39,
    currency: 'CNY',
    cycle: 'monthly',
    note: '每月固定月租',
    defaultPaymentMethodId: 'pm_wechat',
  },
  {
    name: 'B站大会员',
    icon: 'Tv',
    color: '#DB869C',
    billingMode: 'fixed',
    defaultAmount: 108,
    currency: 'CNY',
    cycle: 'yearly',
    note: '年度大会员',
    defaultPaymentMethodId: 'pm_alipay',
  },
  {
    name: '网易云黑胶VIP',
    icon: 'Music',
    color: '#CF7474',
    billingMode: 'fixed',
    defaultAmount: 15,
    currency: 'CNY',
    cycle: 'monthly',
    note: '音乐连续包月',
    defaultPaymentMethodId: 'pm_wechat',
  },
  {
    name: 'iCloud+ 200GB',
    icon: 'Cloud',
    color: '#6C98C9',
    billingMode: 'fixed',
    defaultAmount: 21,
    currency: 'CNY',
    cycle: 'monthly',
    note: '苹果云空间',
    defaultPaymentMethodId: 'pm_alipay',
  },
];

export const MORANDI_PALETTE = [
  '#E59F87', '#DF826C', '#C97B63', '#C59B76', '#8AB089',
  '#7CA396', '#68A4B8', '#7B9EC2', '#6E7FE0', '#9D8EC4',
  '#CA93AC', '#D28A98', '#79A7AC', '#8393B3', '#95AD74', '#98A0AE',
];

// 63 Rich Icons across Meals, Campus, Daily, Tech/AI, Transport, Health, Entertainment & Finance
export const SELECTABLE_ICONS = [
  // Food & Drinks
  'Croissant', 'Utensils', 'Soup', 'Coffee', 'Apple', 'Pizza', 'IceCream',
  'Sandwich', 'CupSoda', 'Beer', 'Cake', 'Flame',
  // Campus & Dorm Daily
  'Droplets', 'ShoppingBag', 'ShoppingCart', 'Package', 'Shirt', 'Scissors',
  'Umbrella', 'Key', 'Home', 'Bed', 'Bath', 'WashingMachine',
  // Study & Work
  'GraduationCap', 'BookOpen', 'PenTool', 'Library', 'Printer', 'NotebookPen', 'Briefcase',
  // Tech, AI & Servers
  'Bot', 'Brain', 'Cpu', 'Code2', 'Server', 'Globe', 'Wifi', 'Zap',
  'Smartphone', 'Laptop', 'HardDrive', 'Headphones', 'Camera', 'Cloud',
  // Transport & Travel
  'TrainFront', 'Bus', 'Car', 'Bike', 'Plane', 'MapPin', 'Compass',
  // Entertainment, Sports & Health
  'Gamepad2', 'Tv', 'Film', 'Music', 'Ticket', 'Dumbbell', 'HeartPulse',
  'Pill', 'Stethoscope', 'Gift', 'Heart', 'Users', 'Cat', 'Dog',
  // Finance & General
  'CreditCard', 'Wallet', 'Coins', 'PiggyBank', 'Repeat', 'Sparkles', 'Star',
  'RotateCcw', 'PlusCircle', 'MoreHorizontal'
];
