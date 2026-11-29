import type { StoreCategory } from '../api/types';

export interface StoreCategoryMeta {
  id: StoreCategory | 'all';
  label: string;
}

export const STORE_CATEGORY_TABS: StoreCategoryMeta[] = [
  { id: 'all', label: 'All' },
  { id: 'vision_ocr', label: 'Vision & OCR' },
  { id: 'finance_freelance', label: 'Finance & Freelance' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'legal_docs', label: 'Legal & Docs' },
  { id: 'devtools', label: 'Developer Tools' },
  { id: 'games', label: 'Games' },
];

export const PUBLISHABLE_STORE_CATEGORIES: Array<{ id: StoreCategory; label: string }> = [
  { id: 'vision_ocr', label: 'Vision & OCR' },
  { id: 'finance_freelance', label: 'Finance & Freelance' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'legal_docs', label: 'Legal & Docs' },
  { id: 'devtools', label: 'Developer Tools' },
  { id: 'games', label: 'Games' },
];

export function inferGadgetStoreCategory(slugOrTitle?: string | null): StoreCategory {
  const s = String(slugOrTitle ?? '').toLowerCase();
  if (/(?:game|arena|duel|tic-tac|chess|puzzle|quiz|rpg|board)/.test(s) && !s.includes('action-board') && !s.includes('clipboard')) {
    return 'games';
  }
  if (s.includes('receipt') || s.includes('invoice') || s.includes('expense')) return 'finance_freelance';
  if (s.includes('nda') || s.includes('contract') || s.includes('legal')) return 'legal_docs';
  if (s.includes('ocr') || s.includes('vision') || s.includes('calorie')) return 'vision_ocr';
  if (s.includes('dev') || s.includes('json') || s.includes('regex') || s.includes('sql')) return 'devtools';
  return 'productivity';
}

export function formatStoreCategoryLabel(category?: StoreCategory | string | null): string {
  const found = STORE_CATEGORY_TABS.find((c) => c.id === category);
  return found && found.id !== 'all' ? found.label : 'Productivity';
}
