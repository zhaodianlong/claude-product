/* 个人消费记账 · 常量：预设分类、分类色、图标、限额（PRD 附录 A、3.5.6、5.x） */
(function (L) {
  'use strict';

  const STORAGE_KEY = 'ledger.v1.data';
  const CORRUPT_PREFIX = 'ledger.v1.corrupt.';
  const SCHEMA_VERSION = 1;

  const MAX_RECORDS = 10000;      // 软上限
  const WARN_RECORDS = 8000;      // 达到后提示备份
  const MAX_CATEGORIES = 30;
  const MAX_AMOUNT = 99999999;    // 单笔上限 999,999.99 元，单位分
  const MIN_DATE = '2000-01-01';
  const MIN_MONTH = '2000-01';

  const OTHER_ID = 'c_other';
  const OTHER_COLOR = '#8A9099';
  const OTHER_TINT = '#EEF0F2';

  /* 分类色。数组顺序就是色板顺序，已通过相邻色可分辨性校验（含色弱模拟），不要调整 */
  const PALETTE = [
    { name: '草莓红', color: '#DB4241', tint: '#FEE4E1' },
    { name: '天空蓝', color: '#288DD4', tint: '#DBEEFE' },
    { name: '薄荷绿', color: '#269E5F', tint: '#D5F5DE' },
    { name: '鸢尾紫', color: '#7D5EE0', tint: '#EAE8FE' },
    { name: '蜜桃橙', color: '#DC701C', tint: '#FEE6D7' },
    { name: '湖水青', color: '#1397A3', tint: '#D1F3F6' },
    { name: '蜂蜜黄', color: '#B38F12', tint: '#F7EBCA' },
    { name: '玫紫', color: '#CA4BB5', tint: '#FEE1F7' },
  ];
  const PALETTE_COLORS = PALETTE.map((p) => p.color);
  const isCategoryColor = (c) => PALETTE_COLORS.indexOf(c) !== -1;

  /** 分类色 → 图标浅底色（查表，不单独存储） */
  function tintOf(color) {
    if (color === OTHER_COLOR) return OTHER_TINT;
    const hit = PALETTE.find((p) => p.color === color);
    return hit ? hit.tint : '#F3F0F1';
  }

  /* 预设分类，顺序即默认排序 */
  const PRESET_CATEGORIES = [
    { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241' },
    { id: 'c_grocery', name: '买菜', icon: '🥬', color: '#269E5F' },
    { id: 'c_transport', name: '交通', icon: '🚌', color: '#288DD4' },
    { id: 'c_shopping', name: '购物', icon: '🛒', color: '#CA4BB5' },
    { id: 'c_housing', name: '居住', icon: '🏠', color: '#7D5EE0' },
    { id: 'c_utilities', name: '水电燃气', icon: '💡', color: '#B38F12' },
    { id: 'c_telecom', name: '通讯', icon: '📱', color: '#1397A3' },
    { id: 'c_medical', name: '医疗', icon: '💊', color: '#DB4241' },
    { id: 'c_study', name: '学习', icon: '📚', color: '#288DD4' },
    { id: 'c_entertainment', name: '娱乐', icon: '🎮', color: '#DC701C' },
    { id: 'c_fashion', name: '服饰美容', icon: '👗', color: '#CA4BB5' },
    { id: 'c_gifts', name: '人情', icon: '🎁', color: '#DC701C' },
    { id: 'c_pet', name: '宠物', icon: '🐾', color: '#269E5F' },
    { id: 'c_other', name: '其他', icon: '📦', color: OTHER_COLOR },
  ];

  /* 新增分类时可选的图标（40 个） */
  const EMOJIS = [
    '🍜', '🥬', '🚌', '🛒', '🏠', '💡', '📱', '💊', '📚', '🎮',
    '👗', '🎁', '🐾', '📦', '☕', '🍰', '🍎', '🚗', '⛽', '🚇',
    '✈️', '🏖️', '🎬', '🎵', '🏋️', '⚽', '🐶', '🐱', '🌱', '🛋️',
    '🧴', '💇', '💄', '👶', '🎓', '💼', '💻', '🔧', '🧾', '❤️',
  ];

  /* 支付方式为 P1，V1.0 只在数据结构里保留取值范围 */
  const PAYMENTS = ['wechat', 'alipay', 'cash', 'card', 'other'];

  /* 装饰图（由 art/ 目录下的生成艺术导出；文件缺失时空状态和卡片会退回到纯色） */
  const ART = { emptyBills: 'assets/empty-bills.webp' };

  L.data = {
    STORAGE_KEY, CORRUPT_PREFIX, SCHEMA_VERSION, ART,
    MAX_RECORDS, WARN_RECORDS, MAX_CATEGORIES, MAX_AMOUNT, MIN_DATE, MIN_MONTH,
    OTHER_ID, OTHER_COLOR, OTHER_TINT,
    PALETTE, isCategoryColor, tintOf, PRESET_CATEGORIES, EMOJIS, PAYMENTS,
  };
})(window.Ledger = window.Ledger || {});
