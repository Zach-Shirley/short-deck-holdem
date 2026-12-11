# Short Deck Hold'em

Short Deck (also called 6+) Hold'em for 2 to 6 seats, against bots or friends passing one screen. The deck is 36 cards, 6 through ace; a flush beats a full house; and A-6-7-8-9 counts as a straight.

**Play:** https://short-deck-holdem.vercel.app

**Status:** Playable and play-tested (December 2026). Installs as an app and plays offline. Desktop browser is the target; phones work.

![A short-deck hand mid-way](docs/table.jpg)

## How to play

1. **Sit down.** "Vs bots" (you plus up to five bots, three skill levels) or "Hot-seat" (friends share one screen, cards hide between turns). 1,000 chips each, blinds 5/10 that rise every 10 hands.
2. **Play No-Limit Hold'em** with the usual two hole cards and five board cards, but the deck has no twos, threes, fours or fives.
3. **Two rules change the ranking.** With fewer cards a flush is harder to make than a full house, so **flush beats full house**. The ace also plays low, so **A-6-7-8-9 is a straight** (nine high, the lowest one). Everything else is standard, including three of a kind losing to a straight.

Hand ranking, best first: royal flush, straight flush, four of a kind, **flush**, **full house**, straight, three of a kind, two pair, one pair, high card.

Keys: F fold, C/K/Space check or call, R/B/Enter bet or raise, A all-in, 1/2/3 size to half/two-thirds/pot, N or Enter next hand. On a phone the action bar sticks to the bottom with thumb-sized buttons. ![Phone layout](docs/mobile.jpg)

## How it works

`src/variant/short-deck-eval.ts` is a seven-card evaluator adapted from the starter's: the straight check lets the ace play just under the six and stops at nine-high, and the flush and full-house categories swap. A slow reference evaluator that scores every five-card subset is kept beside it so the tests can check the fast one. The deck is the standard deck filtered to rank 6 and up (`src/variant/short-deck.ts`). Bots score starting hands by Monte Carlo equity drawn from the 36-card deck, because the Chen formula is calibrated for 52 cards.

```powershell
npm ci
npm run dev        # http://127.0.0.1:5398
npm test
npm run build      # or: $env:BASE_PATH='/play/short-deck-holdem/'; npm run build
```

## Verification

- **Automated tests** (`npm test`, 114): the 36-card deck; flush above full house, and quads/straight flush still above flush; A-6-7-8-9 as a nine-high straight and straight flush, below 6-7-8-9-T, no wraparound, no straight without the six; trips below straight; the fast evaluator against the brute-force reference on 6,000 random 5-7 card hands (score and category identical); the five best cards are always five distinct cards of the hand; showdowns through the engine; 250 bot hands with chips conserved and only 36-card deals; plus the starter's engine, deck, bot and host tests.
- **Browser play-test:** a Haiku agent drove the live site in headless Chromium (2026-12-03): one full game of 30 hands against 5 bots. The sum of all stacks was 6,000 at the end of every hand (checked at hand ends only, not mid-hand), with no page or console errors. It saw all 36 cards and no rank 2, 3, 4 or 5. Across 28 showdowns the winner's hand category was never below another shown hand's. It saw one flush beat a full house (Kings full of Queens lost) and one A-6-7-8-9 straight, nine high, win a pot. The Rules tab shows the 36-card, flush-over-full-house and A-6-7-8-9 lines, with Flush above Full House in the ladder. Reload and Resume, and a second game, were not covered in this run; the Resume code is the one tested in the Joker Hold'em and Omaha repos' host tests.
- **Not tested:** real phones and tablets, iOS install, screen readers, real people playing hot-seat.

## Known limitations

- No online multiplayer; hot-seat only.
- Rule choices: three of a kind loses to a straight (some rooms rank it the other way), and there is no button-blind or ante structure; blinds are the standard small and big blind.
- Bots are heuristic and the three levels play differently. **Easy** plays too many hands, mostly calls, bets small and rarely bluffs. **Medium** raises its good hands and eases off against big bets. **Hard** raises or folds before the flop, bets its strong hands and draws, and takes big bets more seriously. None of them model your tendencies, so a patient player can still beat them. Measured bot against bot by simulation (2026-12-11, heads-up, same deals played from both sides, postflop equity at a fifth of the in-game sample count to keep it fast): over 1,600 hands Hard won 232 ±72 big blinds per 100 from Easy, Medium won 77 ±37 from Easy and Hard won 69 ±59 from Medium. Over 200 Ladder-format matches each, Hard beat Easy 70% of the time, Medium beat Easy 66% and Hard beat Medium 60%.
- No rebuys; busted players are out. Reloading the page during the first hand of a game starts over (nothing is saved yet); after that the next deck is saved so a reload cannot re-deal.

## Story

Zach builds lots of small games under Foundry and wanted to play Short Deck (6+) Hold'em, the fast, action-heavy version popular in high-stakes games. This repo is a copy of his Poker Starter with the 36-card deck and the changed hand ranking plugged in.

The starter reuses the engine of Zach's [Poker Simulator](https://github.com/Zach-Shirley/poker-simulator) (the pure hand engine, evaluator, deck, bots, chip and card UI), without that project's coaching layer, and adds variant hooks, hot-seat play and offline install.

## AI assistance and Zach's role

Built with heavy AI assistance: Claude (Anthropic) wrote the code, tests and docs in a Claude Code session, reusing code from the Poker Simulator, which was also AI-built. Zach chose the game and set the requirements (publication standard, Arcade hosting, offline install). AI agents ran the browser play-test.

## Attribution

- Fonts: [Inter](https://rsms.me/inter/) and [Unbounded](https://github.com/googlefonts/unbounded), both SIL Open Font License 1.1, bundled via Fontsource.
- Card faces, chips, icon and sounds are drawn or synthesized in code; no third-party art or audio.

## License

No license. All rights reserved; source is public to read.
