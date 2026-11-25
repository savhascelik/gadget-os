import type { GadgetSpec } from '../ai/gadgetSpec';
import { actionBoardGadget } from './actionBoard';
import { ndaScannerGadget } from './ndaScanner';
import { receiptSplitterGadget } from './receiptSplitter';
import { toneStudioGadget } from './toneStudio';

export {
  receiptSplitterGadget,
  toneStudioGadget,
  ndaScannerGadget,
  actionBoardGadget,
};

export const DEFAULT_GADGETS: GadgetSpec[] = [
  receiptSplitterGadget,
  toneStudioGadget,
  ndaScannerGadget,
  actionBoardGadget,
];

export function findDefaultGadgetBySlugOrId(slugOrId: string): GadgetSpec | undefined {
  const normalized = slugOrId.trim().toLowerCase();
  return DEFAULT_GADGETS.find(
    (g) => g.slug.toLowerCase() === normalized || g.id.toLowerCase() === normalized
  );
}
