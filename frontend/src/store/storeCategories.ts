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
];

export const PUBLISHABLE_STORE_CATEGORIES: Array<{ id: StoreCategory; label: string }> = [
  { id: 'vision_ocr', label: 'Vision & OCR' },
  { id: 'finance_freelance', label: 'Finance & Freelance' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'legal_docs', label: 'Legal & Docs' },
  { id: 'devtools', label: 'Developer Tools' },
];

export function formatStoreCategoryLabel(category?: StoreCategory | string | null): string {
  const found = STORE_CATEGORY_TABS.find((c) => c.id === category);
  return found && found.id !== 'all' ? found.label : 'Productivity';
}
