import {
  formatCricketBallNotation,
  formatPendingCommentary,
} from './format';
import type { BallMessage } from './types';

export type OverRingVariant = 'desktop' | 'phone' | 'compact';

export interface OverRingGeometryConfig {
  variant: OverRingVariant;
  boxSize: number;
  center: number;
  orbitRadius: number;
  baseBallSize: number;
  centreDiscSize: number;
  centreDiscOffset: number;
  guideDiameter: number | null;
  guideOffset: number | null;
  minGap: number;
}

export const OVER_RING_GEOMETRIES: Record<OverRingVariant, OverRingGeometryConfig> = {
  desktop: {
    variant: 'desktop',
    boxSize: 340,
    center: 170,
    orbitRadius: 134,
    baseBallSize: 56,
    centreDiscSize: 188,
    centreDiscOffset: 76,
    guideDiameter: 268,
    guideOffset: 36,
    minGap: 4,
  },
  phone: {
    variant: 'phone',
    boxSize: 268,
    center: 134,
    orbitRadius: 106,
    baseBallSize: 48,
    centreDiscSize: 152,
    centreDiscOffset: 58,
    guideDiameter: null,
    guideOffset: null,
    minGap: 4,
  },
  compact: {
    variant: 'compact',
    boxSize: 236,
    center: 118,
    orbitRadius: 93,
    baseBallSize: 44,
    centreDiscSize: 134,
    centreDiscOffset: 51,
    guideDiameter: null,
    guideOffset: null,
    minGap: 4,
  },
};

export interface OverRingBallVisual {
  fillVar: string;
  textVar: string;
  shortText: string;
  resultWord: string;
  ariaLabel: string;
  centerSummary: string;
}

export interface OverRingSlot {
  index: number;
  angleRad: number;
  left: number;
  top: number;
  size: number;
  ball: BallMessage | null;
  visual: OverRingBallVisual | null;
}

export interface ComputedOverRingLayout {
  geometry: OverRingGeometryConfig;
  slotCount: number;
  ballSize: number;
  slots: OverRingSlot[];
}

export function getOverRingWord(ball: BallMessage): string {
  if (ball.wicket) return 'WICKET';
  if (ball.extraType === 'wide') return 'WIDE';
  if (ball.extraType === 'noball') return 'NO BALL';
  if (ball.runs === 6) return 'SIX';
  if (ball.runs === 4) return 'FOUR';
  if (ball.runs === 0) return 'DOT';
  if (ball.runs === 1) return 'SINGLE';
  if (ball.runs === 2) return 'TWO';
  if (ball.runs === 3) return 'THREE';
  return `${ball.runs} RUNS`;
}

function getRingAriaOutcome(ball: BallMessage): string {
  if (ball.wicket) return 'wicket';
  if (ball.extraType === 'wide') {
    return ball.runs > 1 ? `wide plus ${ball.runs - 1}` : 'wide';
  }
  if (ball.extraType === 'noball') {
    const extraRuns = ball.runs - ball.extras;
    return extraRuns > 0 ? `no ball plus ${extraRuns}` : 'no ball';
  }
  if (ball.runs === 6) return 'six';
  if (ball.runs === 4) return 'four';
  if (ball.runs === 0) return 'dot';
  if (ball.runs === 1) return 'single';
  return `${ball.runs} runs`;
}

const TRAILING_SCORE_RE =
  /\s*\(\s*\d+\/\d+\s*,\s*\d+(?:\.\d+)?\s*(?:ov)?\.?\s*\)\.?$/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatOverRingSummary(ball: BallMessage): string {
  if (!ball.commentary) {
    return formatPendingCommentary(ball);
  }
  const text = ball.commentary.trim().replace(TRAILING_SCORE_RE, '').trim();
  const notation = formatCricketBallNotation(ball.over, ball.ball);
  const leadingMatchupRe = new RegExp(
    `^(?:${escapeRegex(notation)}[:\\s]+)?${escapeRegex(ball.bowler)}\\s+to\\s+${escapeRegex(ball.batter)}[:\\s·-]*`,
    'i',
  );
  const stripped = text.replace(leadingMatchupRe, '').trim();
  return stripped.length > 0 ? stripped : text;
}

export function getOverRingBallVisual(ball: BallMessage): OverRingBallVisual {
  const notation = formatCricketBallNotation(ball.over, ball.ball);
  const resultWord = getOverRingWord(ball);
  const ariaLabel = `Ball ${notation}, ${getRingAriaOutcome(ball)}`;
  const centerSummary = formatOverRingSummary(ball);

  if (ball.wicket) {
    return {
      fillVar: 'var(--red)',
      textVar: 'var(--white)',
      shortText: 'W',
      resultWord,
      ariaLabel,
      centerSummary,
    };
  }

  if (ball.extraType === 'wide') {
    const extra = ball.runs - 1;
    return {
      fillVar: 'var(--amber)',
      textVar: 'var(--night)',
      shortText: extra > 0 ? `Wd+${extra}` : 'Wd',
      resultWord,
      ariaLabel,
      centerSummary,
    };
  }

  if (ball.extraType === 'noball') {
    const batRuns = ball.runs - ball.extras;
    return {
      fillVar: 'var(--amber)',
      textVar: 'var(--night)',
      shortText: batRuns > 0 ? `Nb+${batRuns}` : 'Nb',
      resultWord,
      ariaLabel,
      centerSummary,
    };
  }

  if (ball.runs === 6) {
    return {
      fillVar: 'var(--sky)',
      textVar: 'var(--night)',
      shortText: '6',
      resultWord,
      ariaLabel,
      centerSummary,
    };
  }

  if (ball.runs === 4) {
    return {
      fillVar: 'var(--lime)',
      textVar: 'var(--night)',
      shortText: '4',
      resultWord,
      ariaLabel,
      centerSummary,
    };
  }

  return {
    fillVar: 'var(--white)',
    textVar: 'var(--night)',
    shortText: String(ball.runs),
    resultWord,
    ariaLabel,
    centerSummary,
  };
}

export function computeOverRingSlotCount(deliveries: readonly BallMessage[]): number {
  let legalBowled = 0;
  for (const ball of deliveries) {
    if (ball.extraType === null) {
      legalBowled += 1;
    }
  }
  const remainingLegal = Math.max(0, 6 - legalBowled);
  return Math.max(6, deliveries.length + remainingLegal);
}

export function computeOverRingBallSize(
  geometry: OverRingGeometryConfig,
  slotCount: number,
): number {
  if (slotCount <= 1) {
    return geometry.baseBallSize;
  }
  const chordSpacing =
    2 * geometry.orbitRadius * Math.sin(Math.PI / slotCount) - geometry.minGap;
  return Math.max(24, Math.floor(Math.min(geometry.baseBallSize, chordSpacing)));
}

export function computeOverRingLayout(
  variant: OverRingVariant,
  deliveries: readonly BallMessage[],
): ComputedOverRingLayout {
  const geometry = OVER_RING_GEOMETRIES[variant];
  const slotCount = computeOverRingSlotCount(deliveries);
  const ballSize = computeOverRingBallSize(geometry, slotCount);
  const slots: OverRingSlot[] = [];

  for (let i = 0; i < slotCount; i++) {
    const angleRad = (i * 2 * Math.PI) / slotCount;
    const left = Number(
      (geometry.center + geometry.orbitRadius * Math.sin(angleRad) - ballSize / 2).toFixed(2),
    );
    const top = Number(
      (geometry.center - geometry.orbitRadius * Math.cos(angleRad) - ballSize / 2).toFixed(2),
    );
    const ball = deliveries[i] ?? null;

    slots.push({
      index: i,
      angleRad,
      left,
      top,
      size: ballSize,
      ball,
      visual: ball ? getOverRingBallVisual(ball) : null,
    });
  }

  return {
    geometry,
    slotCount,
    ballSize,
    slots,
  };
}

export interface OverRingSelectionState {
  overNo: number;
  newestSeq: number | null;
  pickedSeq: number | null;
}

export function resolveOverRingSelectedSeq(
  state: OverRingSelectionState,
  overNo: number,
  newestSeq: number | null,
): number | null {
  if (state.overNo !== overNo || state.newestSeq !== newestSeq) {
    return newestSeq;
  }
  return state.pickedSeq ?? newestSeq;
}
