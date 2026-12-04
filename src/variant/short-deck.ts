import { rankOf } from '../engine/cards';
import { freshDeck } from '../engine/deck';
import { STANDARD_RULES } from '../engine/rules';
import { shortDeckRanking } from './short-deck-eval';
import type { Variant } from './types';

/** 36 cards: the standard deck with the twos, threes, fours and fives removed. */
export const shortDeck = () => freshDeck().filter((c) => rankOf(c) >= 6);

export const shortDeckHoldem: Variant = {
  rules: { ...STANDARD_RULES, id: 'short-deck-holdem', deck: shortDeck, ranking: shortDeckRanking },
  name: "Short Deck Hold'em",
  tagline: '36 cards, 6 through ace. A flush beats a full house.',
  howToPlay: [
    'The deck has 36 cards: the twos, threes, fours and fives are taken out.',
    'A flush beats a full house, because with fewer cards a flush is the harder hand to make.',
    'The ace also plays low: A-6-7-8-9 is a straight (nine high), the lowest one. There is no wraparound beyond that.',
    'Three of a kind still loses to a straight. Everything else ranks as in standard poker.',
    'Hands run closer together and big pairs are less safe, so expect more action.',
  ],
  feltLabel: "SHORT DECK HOLD'EM",
  seats: { min: 2, max: 6 },
};
