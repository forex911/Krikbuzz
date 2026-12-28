'use client';

import { useEffect, useState } from 'react';
import { formatCricketBallNotation } from '@/lib/format';
import {
  computeOverRingLayout,
  resolveOverRingSelectedSeq,
  type OverRingVariant,
} from '@/lib/overRing';
import type { BallMessage } from '@/lib/types';

interface OverRingProps {
  overNo: number;
  deliveries: readonly BallMessage[];
  variant?: OverRingVariant | 'auto';
  onSelectBall?: (ball: BallMessage) => void;
}

function resolveViewportVariant(): OverRingVariant {
  if (typeof window === 'undefined') {
    return 'phone';
  }
  if (window.innerWidth >= 1024) {
    return 'desktop';
  }
  if (window.innerWidth >= 360) {
    return 'phone';
  }
  return 'compact';
}

export function OverRing({
  overNo,
  deliveries,
  variant = 'auto',
  onSelectBall,
}: OverRingProps) {
  const [detectedVariant, setDetectedVariant] = useState<OverRingVariant>(() =>
    variant === 'auto' ? 'phone' : variant,
  );

  useEffect(() => {
    if (variant !== 'auto') {
      return;
    }
    const update = () => setDetectedVariant(resolveViewportVariant());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [variant]);

  const activeVariant: OverRingVariant =
    variant === 'auto' ? detectedVariant : variant;

  const latestDelivery =
    deliveries.length > 0 ? deliveries[deliveries.length - 1] ?? null : null;
  const newestSeq = latestDelivery?.seq ?? null;

  const [selectionState, setSelectionState] = useState<{
    overNo: number;
    newestSeq: number | null;
    pickedSeq: number | null;
  }>({
    overNo,
    newestSeq,
    pickedSeq: newestSeq,
  });

  const effectiveSelectedSeq = resolveOverRingSelectedSeq(
    selectionState,
    overNo,
    newestSeq,
  );

  const selectedBall =
    deliveries.find((b) => b.seq === effectiveSelectedSeq) ?? latestDelivery;

  const layout = computeOverRingLayout(activeVariant, deliveries);
  const { geometry, slots, ballSize } = layout;

  const handleSelectBall = (seq: number) => {
    setSelectionState({ overNo, newestSeq, pickedSeq: seq });
    const found = deliveries.find((b) => b.seq === seq);
    if (found && onSelectBall) {
      onSelectBall(found);
    }
  };

  const isPhoneScale = activeVariant !== 'desktop';
  const ballFontSize =
    ballSize >= 52
      ? 20
      : ballSize >= 44
        ? 16
        : 13;

  return (
    <div
      data-testid="over-ring"
      data-variant={activeVariant}
      data-slot-count={layout.slotCount}
      className="relative mx-auto shrink-0 select-none"
      style={{
        width: `${geometry.boxSize}px`,
        height: `${geometry.boxSize}px`,
      }}
    >
      {geometry.guideDiameter !== null && geometry.guideOffset !== null && (
        <div
          aria-hidden="true"
          className="box-border rounded-full border-2 border-dashed border-[var(--violet-line)]"
          style={{
            position: 'absolute',
            left: `${geometry.guideOffset}px`,
            top: `${geometry.guideOffset}px`,
            width: `${geometry.guideDiameter}px`,
            height: `${geometry.guideDiameter}px`,
          }}
        />
      )}

      {/* Centre telemetry disc */}
      <div
        data-testid="over-ring-centre"
        className="flex flex-col items-center justify-center rounded-full bg-[var(--night)] text-center"
        style={{
          position: 'absolute',
          left: `${geometry.centreDiscOffset}px`,
          top: `${geometry.centreDiscOffset}px`,
          width: `${geometry.centreDiscSize}px`,
          height: `${geometry.centreDiscSize}px`,
          paddingLeft: isPhoneScale ? '14px' : '18px',
          paddingRight: isPhoneScale ? '14px' : '18px',
        }}
      >
        {selectedBall ? (
          <>
            <div
              className="tabular-score text-[var(--muted)]"
              style={{ fontSize: isPhoneScale ? '12px' : '13px' }}
            >
              Ball {formatCricketBallNotation(selectedBall.over, selectedBall.ball)}
            </div>
            <div
              className="font-display font-extrabold tracking-tight text-[var(--lime)]"
              style={{
                fontSize: isPhoneScale ? '30px' : '40px',
                lineHeight: 1.05,
              }}
            >
              {slots.find((s) => s.ball?.seq === selectedBall.seq)?.visual?.resultWord ??
                'BALL'}
            </div>
            <div
              className="line-clamp-2 leading-[1.35] text-[var(--white)]"
              style={{ fontSize: isPhoneScale ? '12px' : '13px' }}
            >
              {slots.find((s) => s.ball?.seq === selectedBall.seq)?.visual?.centerSummary ??
                ''}
            </div>
          </>
        ) : (
          <>
            <div
              className="font-semibold text-[var(--muted)]"
              style={{ fontSize: isPhoneScale ? '12px' : '13px' }}
            >
              Over {overNo}
            </div>
            <div
              className="mt-1 font-semibold leading-[1.35] text-[var(--white)]"
              style={{ fontSize: isPhoneScale ? '12px' : '13px' }}
            >
              Waiting for the first ball
            </div>
          </>
        )}
      </div>

      {/* Ring ball buttons and empty future slots */}
      {slots.map((slot) => {
        if (!slot.ball || !slot.visual) {
          return (
            <div
              key={`empty-${slot.index}`}
              aria-hidden="true"
              data-ring-slot="empty"
              className="box-border rounded-full border-[3px] border-dashed border-[var(--white)] bg-transparent"
              style={{
                position: 'absolute',
                left: `${slot.left}px`,
                top: `${slot.top}px`,
                width: `${slot.size}px`,
                height: `${slot.size}px`,
              }}
            />
          );
        }

        const isSelected = selectedBall?.seq === slot.ball.seq;
        const isLatest = latestDelivery?.seq === slot.ball.seq;
        const longLabel = slot.visual.shortText.length > 2;
        const effectiveFontSize = longLabel
          ? Math.max(11, ballFontSize - 5)
          : ballFontSize;

        return (
          <button
            key={slot.ball.seq}
            type="button"
            data-ring-slot="ball"
            data-seq={slot.ball.seq}
            aria-label={slot.visual.ariaLabel}
            aria-pressed={isSelected}
            onClick={() => handleSelectBall(slot.ball!.seq)}
            className={`tabular-score box-border flex items-center justify-center rounded-full border-4 font-extrabold transition ${
              isLatest ? 'animate-ring-ball' : ''
            }`}
            style={{
              position: 'absolute',
              left: `${slot.left}px`,
              top: `${slot.top}px`,
              width: `${slot.size}px`,
              height: `${slot.size}px`,
              backgroundColor: slot.visual.fillVar,
              color: slot.visual.textVar,
              borderColor: isSelected ? 'var(--night)' : slot.visual.fillVar,
              fontSize: `${effectiveFontSize}px`,
              lineHeight: 1,
            }}
          >
            {slot.visual.shortText}
          </button>
        );
      })}
    </div>
  );
}
