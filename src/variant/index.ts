/**
 * THE ONE PLACE a variant plugs in. Everything else reads the active variant from here.
 * See VARIANT_GUIDE.md.
 */
import { shortDeckHoldem } from './short-deck';
import type { Variant } from './types';

export const VARIANT: Variant = shortDeckHoldem;

export type { Variant } from './types';
