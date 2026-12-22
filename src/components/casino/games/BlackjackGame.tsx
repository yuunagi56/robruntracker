import { useCallback, useEffect, useRef, useState } from 'react';
import { Hand, Layers, Play, PlusCircle } from 'lucide-react';
import { formatUsd } from '../../../data/catalog';
import { hapticNotify, hapticTap } from '../../../utils/telegram';
import { BetControls } from '../BetControls';
import {
  createShuffledDeck,
  evaluateBlackjackHand,
  settleBlackjackRound,
  type BlackjackResult,
  type PlayingCard,
} from '../casinoStorage';

interface BlackjackGameProps {
  balance: number;
  onDebit: (amount: number) => boolean;
  onCredit: (amount: number, meta: { netProfit: number }) => void;
}

type BjPhase = 'idle' | 'player' | 'dealer' | 'finished';

function CardTile({
  card,
  hidden = false,
}: {
  card: PlayingCard;
  hidden?: boolean;
}) {
  const isRed = card.suit === '♥' || card.suit === '♦';

  if (hidden) {
    return (
      <div
        aria-label="Скрытая карта дилера"
        className="w-[54px] h-[78px] rounded-xl border-2 border-[var(--border-strong)] bg-[var(--surface-elevated)] flex items-center justify-center shadow-sm shrink-0 animate-node-reveal select-none"
      >
        <div className="w-[40px] h-[64px] rounded-lg border border-dashed border-[var(--ink-muted)]/45 flex items-center justify-center">
          <span className="font-display text-xs font-bold tracking-wider text-[var(--ink-muted)]">
            RR
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-[54px] h-[78px] rounded-xl border border-zinc-300 bg-white text-zinc-900 p-1.5 flex flex-col justify-between shadow-md shrink-0 animate-node-reveal select-none"
      style={{ color: isRed ? '#dc2626' : '#111827' }}
    >
      <div className="flex items-center justify-between leading-none">
        <span className="font-mono-num text-sm font-bold">{card.rank}</span>
        <span className="text-xs">{card.suit}</span>
      </div>
      <div className="text-center text-2xl leading-none">{card.suit}</div>
      <div className="flex items-center justify-end leading-none">
        <span className="font-mono-num text-[11px] font-bold">{card.rank}</span>
      </div>
    </div>
  );
}

const RESULT_COPY: Record<BlackjackResult, { label: string; kind: 'win' | 'loss' | 'push' }> = {
  blackjack: { label: 'Блэкджек! Выплата 3:2', kind: 'win' },
  win: { label: 'Победа! Выплата ×2', kind: 'win' },
  push: { label: 'Ничья — ставка возвращена', kind: 'push' },
  lose: { label: 'Дилер выиграл', kind: 'loss' },
};

export function BlackjackGame({ balance, onDebit, onCredit }: BlackjackGameProps) {
  const [bet, setBet] = useState<number>(5_000);
  const [phase, setPhase] = useState<BjPhase>('idle');
  const [activeBet, setActiveBet] = useState<number>(0);
  const [playerHand, setPlayerHand] = useState<PlayingCard[]>([]);
  const [dealerHand, setDealerHand] = useState<PlayingCard[]>([]);
  const [outcome, setOutcome] = useState<{
    result: BlackjackResult;
    payout: number;
    betTotal: number;
  } | null>(null);

  const deckRef = useRef<PlayingCard[]>(createShuffledDeck(4));
  const timersRef = useRef<number[]>([]);
  const onCreditRef = useRef(onCredit);
  onCreditRef.current = onCredit;

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const drawCard = useCallback((): PlayingCard => {
    if (deckRef.current.length < 20) {
      deckRef.current = createShuffledDeck(4);
    }
    return deckRef.current.pop()!;
  }, []);

  const finishRound = useCallback(
    (finalBet: number, pCards: PlayingCard[], dCards: PlayingCard[]) => {
      const settled = settleBlackjackRound(finalBet, pCards, dCards);
      setOutcome({ ...settled, betTotal: finalBet });
      setPhase('finished');
      const netProfit = settled.payout - finalBet;
      if (settled.result === 'blackjack' || settled.result === 'win') {
        hapticNotify('success');
      } else if (settled.result === 'lose') {
        hapticNotify('error');
      } else {
        hapticTap('light');
      }
      onCreditRef.current(settled.payout, { netProfit });
    },
    []
  );

  const runDealerTurn = useCallback(
    (finalBet: number, pCards: PlayingCard[], initialDealer: PlayingCard[]) => {
      setPhase('dealer');
      const dCards = [...initialDealer];

      const stepDealer = () => {
        const evalD = evaluateBlackjackHand(dCards);
        if (evalD.total < 17) {
          dCards.push(drawCard());
          setDealerHand([...dCards]);
          hapticTap('light');
          const id = window.setTimeout(stepDealer, 360);
          timersRef.current.push(id);
        } else {
          const id = window.setTimeout(() => {
            finishRound(finalBet, pCards, dCards);
          }, 220);
          timersRef.current.push(id);
        }
      };

      const startId = window.setTimeout(stepDealer, 340);
      timersRef.current.push(startId);
    },
    [drawCard, finishRound]
  );

  const handleDeal = () => {
    if (phase === 'player' || phase === 'dealer') return;
    if (bet <= 0 || bet > balance) return;
    if (!onDebit(bet)) return;

    clearTimers();
    hapticTap('medium');

    const p1 = drawCard();
    const d1 = drawCard();
    const p2 = drawCard();
    const d2 = drawCard();
    const pStart = [p1, p2];
    const dStart = [d1, d2];

    setActiveBet(bet);
    setOutcome(null);
    setPlayerHand([p1]);
    setDealerHand([d1]);
    setPhase('player');

    const t1 = window.setTimeout(() => {
      setPlayerHand(pStart);
      setDealerHand(dStart);
      const pEval = evaluateBlackjackHand(pStart);
      const dEval = evaluateBlackjackHand(dStart);
      if (pEval.isBlackjack || dEval.isBlackjack) {
        finishRound(bet, pStart, dStart);
      }
    }, 180);
    timersRef.current.push(t1);
  };

  const handleHit = () => {
    if (phase !== 'player') return;
    hapticTap('light');
    const nextPlayer = [...playerHand, drawCard()];
    setPlayerHand(nextPlayer);

    const pEval = evaluateBlackjackHand(nextPlayer);
    if (pEval.isBust) {
      finishRound(activeBet, nextPlayer, dealerHand);
    } else if (pEval.total === 21) {
      runDealerTurn(activeBet, nextPlayer, dealerHand);
    }
  };

  const handleStand = () => {
    if (phase !== 'player') return;
    hapticTap('medium');
    runDealerTurn(activeBet, playerHand, dealerHand);
  };

  const handleDouble = () => {
    if (phase !== 'player' || playerHand.length !== 2) return;
    if (balance < activeBet) return;
    if (!onDebit(activeBet)) return;

    hapticTap('medium');
    const doubledBet = activeBet * 2;
    setActiveBet(doubledBet);

    const nextPlayer = [...playerHand, drawCard()];
    setPlayerHand(nextPlayer);

    const pEval = evaluateBlackjackHand(nextPlayer);
    if (pEval.isBust) {
      finishRound(doubledBet, nextPlayer, dealerHand);
    } else {
      runDealerTurn(doubledBet, nextPlayer, dealerHand);
    }
  };

  const playerEval = evaluateBlackjackHand(playerHand);
  const hideDealerHole = phase === 'player' && dealerHand.length >= 2;
  const visibleDealerEval = evaluateBlackjackHand(
    hideDealerHole ? [dealerHand[0]] : dealerHand
  );

  const isBusy = phase === 'player' || phase === 'dealer';
  const canDouble = phase === 'player' && playerHand.length === 2 && balance >= activeBet;

  return (
    <div data-testid="casino-game-blackjack" className="space-y-3">
      {/* Felt-Inspired Clean Table Surface */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-3">
        {/* Dealer Zone */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--ink-secondary)]">Дилер (Ленни)</span>
            <span
              data-testid="bj-dealer-score"
              className="font-mono-num font-bold text-[var(--ink)]"
            >
              {dealerHand.length > 0
                ? `${visibleDealerEval.total}${hideDealerHole ? ' + ?' : ''}`
                : '—'}
            </span>
          </div>
          <div className="min-h-[82px] flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {dealerHand.length === 0 ? (
              <div className="w-full h-[78px] rounded-xl border border-dashed border-[var(--border)] flex items-center justify-center text-xs text-[var(--ink-muted)]">
                Дилер добирает до 17
              </div>
            ) : (
              dealerHand.map((card, i) => (
                <CardTile key={card.id} card={card} hidden={hideDealerHole && i === 1} />
              ))
            )}
          </div>
        </div>

        <div className="border-t border-[var(--border)]" />

        {/* Player Zone */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--ink)]">Ваша рука</span>
            <span
              data-testid="bj-player-score"
              className="font-mono-num font-bold"
              style={{
                color: playerEval.isBust
                  ? 'var(--danger)'
                  : playerEval.total === 21
                  ? 'var(--success)'
                  : 'var(--ink)',
              }}
            >
              {playerHand.length > 0
                ? `${playerEval.total}${playerEval.isSoft && playerEval.total < 21 ? ' (мягк.)' : ''}`
                : '—'}
            </span>
          </div>
          <div className="min-h-[82px] flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {playerHand.length === 0 ? (
              <div className="w-full h-[78px] rounded-xl border border-dashed border-[var(--border)] flex items-center justify-center text-xs text-[var(--ink-muted)]">
                Блэкджек 3:2 · Победа ×2
              </div>
            ) : (
              playerHand.map((card) => <CardTile key={card.id} card={card} />)
            )}
          </div>
        </div>
      </div>

      {/* Outcome Banner */}
      {outcome && (
        <div
          data-testid="bj-banner"
          className={`rounded-xl border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
            RESULT_COPY[outcome.result].kind === 'win'
              ? 'border-[var(--success)]/50 bg-[var(--success)]/12 text-[var(--success)]'
              : RESULT_COPY[outcome.result].kind === 'loss'
              ? 'border-[var(--danger)]/50 bg-[var(--danger)]/12 text-[var(--danger)]'
              : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]'
          }`}
        >
          <span>{RESULT_COPY[outcome.result].label}</span>
          <span className="font-mono-num whitespace-nowrap">
            {outcome.payout - outcome.betTotal > 0
              ? `+${formatUsd(outcome.payout - outcome.betTotal)}`
              : outcome.payout - outcome.betTotal < 0
              ? `−${formatUsd(Math.abs(outcome.payout - outcome.betTotal))}`
              : '0 $'}
          </span>
        </div>
      )}

      {/* Action Buttons during Player Turn vs Deal Controls */}
      {phase === 'player' ? (
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="bj-hit-btn"
            onClick={handleHit}
            className="min-h-[48px] rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-bold inline-flex items-center justify-center gap-1 active:scale-[0.98] transition-transform"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Ещё</span>
          </button>
          <button
            type="button"
            data-testid="bj-stand-btn"
            onClick={handleStand}
            className="min-h-[48px] rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] text-xs font-bold inline-flex items-center justify-center gap-1 active:scale-[0.98] transition-transform"
          >
            <Hand className="w-4 h-4 shrink-0" />
            <span>Хватит</span>
          </button>
          <button
            type="button"
            data-testid="bj-double-btn"
            disabled={!canDouble}
            onClick={handleDouble}
            className="min-h-[48px] rounded-2xl border border-[var(--warning)]/60 bg-[var(--warning)]/15 text-[var(--warning)] text-xs font-bold inline-flex items-center justify-center gap-1 disabled:opacity-35 active:scale-[0.98] transition-transform"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>×2</span>
          </button>
        </div>
      ) : (
        <>
          <BetControls bet={bet} onChangeBet={setBet} balance={balance} disabled={isBusy} />
          <button
            type="button"
            data-testid="bj-deal-btn"
            disabled={isBusy || bet <= 0 || bet > balance}
            onClick={handleDeal}
            className="w-full min-h-[48px] rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition-transform"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{phase === 'dealer' ? 'Ход дилера...' : 'Раздать карты'}</span>
          </button>
        </>
      )}
    </div>
  );
}
