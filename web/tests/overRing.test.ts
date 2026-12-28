import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OverRing } from '@/components/OverRing';
import {
  computeOverRingLayout,
  computeOverRingSlotCount,
  getOverRingBallVisual,
  resolveOverRingSelectedSeq,
  type OverRingVariant,
} from '@/lib/overRing';
import {
  EMPTY_OVER_FIXTURE,
  makeOverRingFixtureBall,
  NORMAL_WICKET_SIX_OVER_FIXTURE,
  SEVEN_BALL_OVER_FIXTURE,
  TWELVE_BALL_OVER_FIXTURE,
  WICKET_SIX_OVER_FIXTURE,
} from './overRing.fixtures';

describe('OverRing geometry, slot computation, visuals, and selection', () => {
  it('computes slot count N accurately for 0, 6, 7, and 12 deliveries', () => {
    expect(computeOverRingSlotCount(EMPTY_OVER_FIXTURE)).toBe(6);
    expect(computeOverRingSlotCount(WICKET_SIX_OVER_FIXTURE)).toBe(7); // 4 legal + 1 wide + 2 remaining = 7
    expect(computeOverRingSlotCount(NORMAL_WICKET_SIX_OVER_FIXTURE)).toBe(6);
    expect(computeOverRingSlotCount(SEVEN_BALL_OVER_FIXTURE)).toBe(7);
    expect(computeOverRingSlotCount(TWELVE_BALL_OVER_FIXTURE)).toBe(12);

    // Extreme 16-delivery over shrinks ballSize dynamically to preserve >= 4px gap
    const sixteenDeliveries = Array.from({ length: 16 }, (_, idx) =>
      makeOverRingFixtureBall(500 + idx, 1, Math.min(6, (idx % 6) + 1), {
        extras: idx < 10 ? 1 : 0,
        extraType: idx < 10 ? 'wide' : null,
      }),
    );
    const phone16 = computeOverRingLayout('phone', sixteenDeliveries);
    expect(phone16.slotCount).toBe(16);
    expect(phone16.ballSize).toBeLessThan(48);
  });

  it('positions slots clockwise from 12 o clock without any ball or disc overlap across desktop, phone, and compact sizes', () => {
    const variants: OverRingVariant[] = ['desktop', 'phone', 'compact'];
    const fixtures = [
      EMPTY_OVER_FIXTURE,
      NORMAL_WICKET_SIX_OVER_FIXTURE,
      WICKET_SIX_OVER_FIXTURE,
      SEVEN_BALL_OVER_FIXTURE,
      TWELVE_BALL_OVER_FIXTURE,
    ];

    for (const variant of variants) {
      for (const fixture of fixtures) {
        const layout = computeOverRingLayout(variant, fixture);
        const radius = layout.ballSize / 2;
        const discRadius = layout.geometry.centreDiscSize / 2;

        // First slot sits cleanly at 12 o'clock (horizontally centred)
        const slot0 = layout.slots[0];
        expect(slot0).toBeDefined();
        expect(Math.abs(slot0!.left + radius - layout.geometry.center)).toBeLessThanOrEqual(1);
        expect(slot0!.top + radius).toBeLessThan(layout.geometry.center);

        // No pairwise overlap (>= minGap) and no centre-disc overlap
        for (let i = 0; i < layout.slots.length; i++) {
          const a = layout.slots[i]!;
          const ax = a.left + radius;
          const ay = a.top + radius;

          const distToCenter = Math.hypot(
            ax - layout.geometry.center,
            ay - layout.geometry.center,
          );
          expect(
            distToCenter,
            `${variant} N=${layout.slotCount} slot ${i} clears centre disc`,
          ).toBeGreaterThanOrEqual(discRadius + radius + 3);

          for (let j = i + 1; j < layout.slots.length; j++) {
            const b = layout.slots[j]!;
            const bx = b.left + radius;
            const by = b.top + radius;
            const centerDist = Math.hypot(bx - ax, by - ay);
            expect(
              centerDist - layout.ballSize,
              `${variant} N=${layout.slotCount} gap(${i},${j})`,
            ).toBeGreaterThanOrEqual(3);
          }
        }
      }
    }
  });

  it('maps boundary, extra, wicket, and dot deliveries to exact Fan Arena tokens', () => {
    const four = getOverRingBallVisual(WICKET_SIX_OVER_FIXTURE[0]!);
    expect(four.fillVar).toBe('var(--lime)');
    expect(four.textVar).toBe('var(--night)');
    expect(four.shortText).toBe('4');
    expect(four.resultWord).toBe('FOUR');
    expect(four.ariaLabel).toBe('Ball 3.1, four');

    const six = getOverRingBallVisual(WICKET_SIX_OVER_FIXTURE[2]!);
    expect(six.fillVar).toBe('var(--sky)');
    expect(six.textVar).toBe('var(--night)');
    expect(six.shortText).toBe('6');
    expect(six.resultWord).toBe('SIX');

    const wide = getOverRingBallVisual(WICKET_SIX_OVER_FIXTURE[3]!);
    expect(wide.fillVar).toBe('var(--amber)');
    expect(wide.textVar).toBe('var(--night)');
    expect(wide.shortText).toBe('Wd');

    const noballFour = getOverRingBallVisual(TWELVE_BALL_OVER_FIXTURE[2]!);
    expect(noballFour.fillVar).toBe('var(--amber)');
    expect(noballFour.shortText).toBe('Nb+4');
    expect(noballFour.resultWord).toBe('NO BALL');

    const wicket = getOverRingBallVisual(WICKET_SIX_OVER_FIXTURE[4]!);
    expect(wicket.fillVar).toBe('var(--red)');
    expect(wicket.textVar).toBe('var(--white)');
    expect(wicket.shortText).toBe('W');
    expect(wicket.resultWord).toBe('WICKET');
  });

  it('renders empty over waiting state, default-latest selection, aria attributes, and jumps selection to newest delivery', () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(OverRing, {
        overNo: 4,
        deliveries: EMPTY_OVER_FIXTURE,
        variant: 'desktop',
      }),
    );
    expect(emptyHtml).toContain('Over 4');
    expect(emptyHtml).toContain('Waiting for the first ball');
    expect(emptyHtml.match(/data-ring-slot="empty"/g)).toHaveLength(6);
    expect(emptyHtml).toContain('border-[var(--violet-line)]');

    const populatedHtml = renderToStaticMarkup(
      createElement(OverRing, {
        overNo: 4,
        deliveries: WICKET_SIX_OVER_FIXTURE,
        variant: 'desktop',
      }),
    );
    expect(populatedHtml).toContain('Ball 3.4');
    expect(populatedHtml).toContain('WICKET');
    expect(populatedHtml).toContain('Caught at deep cover.');
    expect(populatedHtml).not.toContain('P. Cummins to S. Yadav:');
    expect(populatedHtml).toContain('aria-label="Ball 3.1, four"');
    expect(populatedHtml).toContain('aria-pressed="true"');
    expect(populatedHtml.match(/data-ring-slot="ball"/g)).toHaveLength(5);
    expect(populatedHtml.match(/data-ring-slot="empty"/g)).toHaveLength(2);

    // Clicking an older ball keeps manual selection until a newer ball arrives or over changes
    const manuallySelected = { overNo: 4, newestSeq: 105, pickedSeq: 101 };
    expect(resolveOverRingSelectedSeq(manuallySelected, 4, 105)).toBe(101);
    expect(resolveOverRingSelectedSeq(manuallySelected, 4, 106)).toBe(106);
    expect(resolveOverRingSelectedSeq(manuallySelected, 5, null)).toBeNull();
  });
});
