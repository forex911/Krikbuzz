import {
  formatFeedChipLabel,
  getBallChipInfo,
  type BallChipKind,
} from '@/lib/format';
import type { BallMessage } from '@/lib/types';

interface BallChipProps {
  ball: BallMessage;
  size?: 'compact' | 'feed';
  animate?: boolean;
}

const KIND_CLASSES: Record<BallChipKind, string> = {
  dot: 'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
  run: 'border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)]',
  four: 'border-[var(--four)] bg-[var(--four)] text-[var(--boundary-ink)] font-bold',
  six: 'border-[var(--six)] bg-[var(--six)] text-[var(--boundary-ink)] font-bold',
  wicket:
    'border-[var(--wicket)] bg-[var(--wicket)] text-[var(--boundary-ink)] font-bold',
  wide: 'border-[var(--extra-bg)] bg-[var(--extra-bg)] text-[var(--extra-text)] font-semibold',
  noball:
    'border-[var(--extra-bg)] bg-[var(--extra-bg)] text-[var(--extra-text)] font-semibold',
};

function getAnimationClass(kind: BallChipKind, animate: boolean): string {
  if (!animate) return '';
  if (kind === 'four') return 'animate-chip-four';
  if (kind === 'six') return 'animate-chip-six';
  if (kind === 'wicket') return 'animate-chip-wicket';
  return '';
}

export function BallChip({
  ball,
  size = 'compact',
  animate = false,
}: BallChipProps) {
  const info = getBallChipInfo(ball);
  const animClass = getAnimationClass(info.kind, animate);

  if (size === 'compact') {
    return (
      <span
        aria-label={info.ariaLabel}
        title={info.badgeText}
        className={`tabular-score inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border px-1.5 text-xs font-bold min-[360px]:h-8 min-[360px]:min-w-8 min-[360px]:px-2 ${KIND_CLASSES[info.kind]} ${animClass}`}
      >
        {info.shortLabel}
      </span>
    );
  }

  return (
    <span
      aria-label={info.ariaLabel}
      className={`tabular-score inline-flex h-7 shrink-0 items-center rounded-full border px-2.5 text-xs font-bold tracking-wide uppercase ${KIND_CLASSES[info.kind]} ${animClass}`}
    >
      {formatFeedChipLabel(ball)}
    </span>
  );
}
