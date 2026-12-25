import { getBallChipInfo, type BallChipKind } from '@/lib/format';
import type { BallMessage } from '@/lib/types';

interface BallChipProps {
  ball: BallMessage;
  size?: 'compact' | 'feed';
  animate?: boolean;
}

const KIND_CLASSES: Record<BallChipKind, string> = {
  dot: 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
  run: 'border-[#33486B] bg-[#162238] text-[var(--text-primary)]',
  four: 'border-[var(--four-border)] bg-[var(--four-bg)] text-[var(--four-text)]',
  six: 'border-[var(--six-bg)] bg-[var(--six-bg)] text-[var(--six-ink)] font-bold',
  wicket:
    'border-[var(--wicket-border)] bg-[var(--wicket-bg)] text-[var(--wicket-text)] font-bold',
  wide: 'border-dashed border-[#64748B] bg-[#121C2D] text-[#E2E8F0]',
  noball: 'border-dashed border-[#94A3B8] bg-[#162235] text-[#F1F5F9]',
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
        className={`font-mono-code inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md border px-1.5 text-xs font-semibold tabular-score ${KIND_CLASSES[info.kind]} ${animClass}`}
      >
        {info.shortLabel}
      </span>
    );
  }

  return (
    <span
      aria-label={info.ariaLabel}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${KIND_CLASSES[info.kind]} ${animClass}`}
    >
      <span className="font-mono-code text-xs tabular-score">
        {info.shortLabel}
      </span>
      <span>{info.badgeText}</span>
    </span>
  );
}
