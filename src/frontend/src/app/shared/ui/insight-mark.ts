import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** What an insight says, as a shape. */
export type InsightMarkKind =
  | 'changeUp'
  | 'changeDown'
  | 'paceUp'
  | 'paceDown'
  | 'largePayment'
  | 'frequentSmall'
  | 'newSubscription'
  | 'priceUp'
  | 'priceDown'
  | 'uncategorized';

interface MarkRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Context (the usual, the earlier payments) is drawn faded; the insight's own bar in full. */
  readonly faded: boolean;
  /** Dashed and empty: no colour yet (uncategorized). */
  readonly outline: boolean;
}

/** Bars standing on a baseline at y = 27 of a 32 × 32 box (centred afterwards). */
const bar = (x: number, height: number, faded = false, width = 6): MarkRect => ({
  x,
  y: 27 - height,
  width,
  height,
  faded,
  outline: false,
});
const outlineBar = (x: number, height: number): MarkRect => ({
  ...bar(x + 0.75, height - 1.5, false, 4.5),
  outline: true,
});
const track = (from: number, to: number, faded: boolean): MarkRect => ({
  x: from,
  y: 13,
  width: to - from,
  height: 6,
  faded,
  outline: false,
});
const tick: MarkRect = { x: 16, y: 5, width: 2, height: 22, faded: true, outline: false };

/** Centres a mark vertically, so a short one doesn't sit low in its tile. */
function centred(rects: MarkRect[]): MarkRect[] {
  const top = Math.min(...rects.map((r) => r.y));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  const shift = (32 - (bottom - top)) / 2 - top;
  return rects.map((r) => ({ ...r, y: r.y + shift }));
}

const MARKS: Record<InsightMarkKind, MarkRect[]> = {
  // The usual month, then this one.
  changeUp: centred([bar(8, 9, true), bar(18, 20)]),
  changeDown: centred([bar(8, 20, true), bar(18, 9)]),
  // The month's progress past (or short of) the usual line.
  paceUp: centred([track(4, 28, true), track(4, 24, false), tick]),
  paceDown: centred([track(4, 28, true), track(4, 11, false), tick]),
  // One payment towering over the usual ones.
  largePayment: centred([
    bar(3, 6, true, 5),
    bar(10, 8, true, 5),
    bar(17, 5, true, 5),
    bar(24, 22, false, 5),
  ]),
  // Small payments, more of them than usual.
  frequentSmall: centred([
    bar(2, 9, true, 4),
    bar(8, 9, true, 4),
    bar(14, 9, true, 4),
    bar(20, 9, false, 4),
    bar(26, 9, false, 4),
  ]),
  // A steady rhythm of equal payments.
  newSubscription: centred([bar(4, 13), bar(13, 13), bar(22, 13)]),
  // The rhythm, with the latest payment taller or shorter.
  priceUp: centred([bar(4, 12, true), bar(13, 12, true), bar(22, 19)]),
  priceDown: centred([bar(4, 18, true), bar(13, 18, true), bar(22, 10)]),
  // An empty bar beside the others: no category, no colour yet.
  uncategorized: centred([bar(4, 10, true), bar(13, 16, true), outlineBar(22, 20)]),
};

/**
 * The tile at the start of an insight row: a tiny chart of what the insight says, built from the
 * app icon's rounded bars. Decorative (the row's text says it all). Its colour is `color` on the
 * host, normally the category's `--chart-n`; the tile is that colour, faint.
 */
@Component({
  selector: 'app-insight-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 32 32" width="24" height="24" focusable="false">
      @for (r of rects(); track $index) {
        <rect
          [attr.x]="r.x"
          [attr.y]="r.y"
          [attr.width]="r.width"
          [attr.height]="r.height"
          [attr.rx]="r.width / 2"
          [class.faded]="r.faded"
          [class.outline]="r.outline"
        />
      }
    </svg>
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      flex: none;
      width: 40px;
      height: 40px;
      border-radius: var(--radius-button);
      background: color-mix(in srgb, currentColor 16%, transparent);
    }
    rect {
      fill: currentColor;
    }
    .faded {
      fill-opacity: 0.4;
    }
    .outline {
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-dasharray: 2 2;
    }
  `,
})
export class InsightMark {
  readonly kind = input.required<InsightMarkKind>();

  protected readonly rects = computed(() => MARKS[this.kind()]);
}
