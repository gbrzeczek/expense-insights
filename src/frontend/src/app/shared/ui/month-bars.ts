import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { haptic, prefersReducedMotion } from '../platform';

export interface MonthBar {
  /** Short month name under the bar (`paź`). */
  readonly label: string;
  /** A second line under the label, e.g. the year under January. */
  readonly sublabel?: string;
  /** Spoken label, e.g. "październik 2026: 4 210,00 zł". */
  readonly description: string;
  /** Positive spending. */
  readonly amount: number;
  readonly selected?: boolean;
  /** Not imported to its end: drawn as an outline. */
  readonly partial?: boolean;
  /** The projected total for a month in progress: an outline above the bar. */
  readonly projected?: number | null;
  readonly link?: string;
  readonly queryParams?: Params;
}

/** Width of one bar's column; also the touch target. */
const COLUMN_PX = 48;

/** A month this many times the next largest is drawn cut off, so it doesn't flatten the rest. */
const OUTLIER_RATIO = 1.4;

/** Headroom above the second largest month when the largest is cut off. */
const OUTLIER_HEADROOM = 1.15;

/**
 * Whether the bars' values are shown in thousands (`16,6`), with the unit said once next to the
 * chart's title; otherwise in whole złoty. Short values fit a 48 px column, `16,6 tys.` doesn't.
 */
export function monthBarsInThousands(bars: readonly MonthBar[]): boolean {
  return bars.some((b) => Math.abs(b.amount) >= 1000);
}

/**
 * A bar chart of monthly spending from a zero baseline, with an optional dashed line at the usual
 * month. Each bar is labelled on its top: in thousands when any month reaches a thousand (see
 * {@link monthBarsInThousands}; the caller names the unit), else in whole złoty. A month far above
 * the rest is cut off with a break mark instead of setting the scale. With a link, a bar selects
 * its month in place (`replaceUrl`, so Back leaves the screen instead of replaying months). The window doesn't
 * move when the selection does: the chart scrolls sideways and brings the selected month into view.
 * Heights animate when the numbers change; arrow keys move the selection.
 */
@Component({
  selector: 'app-month-bars',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'onKey($event)' },
  template: `
    <div
      class="scroller"
      #scroller
      [class.scroller--more-before]="moreBefore()"
      [class.scroller--more-after]="moreAfter()"
      (scroll)="measureScroll()"
    >
      <div class="bars" [class.bars--sublabels]="hasSublabels()">
        @if (usualHeight() !== null) {
          <span class="bars__overlay" aria-hidden="true">
            <span class="bars__usual" [style.bottom.%]="usualHeight()"></span>
          </span>
        }
        @for (bar of rows(); track bar.description) {
          <a
            class="bars__column"
            data-pressable
            [class.bars__column--selected]="bar.selected"
            [class.bars__column--partial]="bar.partial"
            [class.bars__column--capped]="bar.capped"
            [routerLink]="bar.link ?? null"
            [queryParams]="bar.queryParams"
            [replaceUrl]="true"
            (click)="select()"
            [attr.aria-label]="bar.description"
            [attr.aria-current]="bar.selected ? 'date' : null"
          >
            <span class="bars__plot" aria-hidden="true">
              <span class="bars__value numeric" [style.bottom.%]="bar.top">{{ bar.compact }}</span>
              @if (bar.projectedHeight !== null) {
                <span class="bars__projection" [style.height.%]="bar.projectedHeight"></span>
              }
              <span class="bars__bar" [style.height.%]="bar.height"></span>
            </span>
            <span class="bars__label" aria-hidden="true">
              {{ bar.label }}
              @if (bar.sublabel) {
                <span class="bars__sublabel">{{ bar.sublabel }}</span>
              }
            </span>
          </a>
        }
      </div>
    </div>
  `,
  styles: `
    // The strip scrolls inside its card: it must not make the card (and the page) wider.
    :host {
      display: block;
      min-width: 0;
      contain: inline-size;
    }
    .scroller {
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x proximity;
      scrollbar-width: none;
      // Room for the focus ring of the first and last column.
      padding: 2px;
      margin: -2px;
      // Bars fade out at an edge with more months past it, a hint that the strip scrolls.
      --fade-before: 0px;
      --fade-after: 0px;
      mask-image: linear-gradient(
        to right,
        transparent,
        currentColor var(--fade-before),
        currentColor calc(100% - var(--fade-after)),
        transparent
      );

      &::-webkit-scrollbar {
        display: none;
      }
    }
    .scroller--more-before {
      --fade-before: var(--space-4);
    }
    .scroller--more-after {
      --fade-after: var(--space-4);
    }
    .bars {
      --plot-height: 96px;
      --value-height: 20px;
      --label-height: 20px;
      position: relative;
      display: grid;
      // As wide as all its columns, so the usual line spans the months scrolled out of view too.
      width: max-content;
      min-width: 100%;
      grid-auto-columns: minmax(${COLUMN_PX}px, 1fr);
      grid-auto-flow: column;
      gap: var(--space-1);
    }
    .bars--sublabels {
      --label-height: 36px;
    }
    // Exactly over the plot area: below the value labels, above the month labels.
    .bars__overlay {
      position: absolute;
      top: calc(var(--value-height) + var(--space-1));
      right: 0;
      left: 0;
      height: var(--plot-height);
      pointer-events: none;
    }
    .bars__usual {
      position: absolute;
      right: 0;
      left: 0;
      border-top: 1px dashed var(--color-ink-muted);
      transition: bottom var(--duration-base) var(--ease);
    }
    .bars__column {
      display: grid;
      grid-template-rows: var(--value-height) var(--plot-height) var(--label-height);
      gap: var(--space-1);
      justify-items: center;
      min-height: var(--touch-target);
      border-radius: var(--radius-control);
      color: var(--color-ink-muted);
      text-decoration: none;
      scroll-snap-align: center;
      -webkit-tap-highlight-color: transparent;
    }
    // On top of its bar (or projection); the tallest reaches into the row kept above the plot.
    // The card's colour behind it breaks the usual line where it crosses the value.
    .bars__value {
      position: absolute;
      left: 50%;
      margin-bottom: var(--space-1);
      padding-inline: var(--space-1);
      background: var(--color-surface);
      transform: translateX(-50%);
      transition: bottom var(--duration-base) var(--ease);
    }
    .bars__value,
    .bars__label {
      font-size: var(--text-meta);
      line-height: var(--value-height);
      white-space: nowrap;
    }
    .bars__label {
      grid-row: 3;
      display: grid;
      justify-items: center;
      align-content: start;
    }
    .bars__sublabel {
      line-height: 1.2;
      color: var(--color-ink-subtle);
    }
    // Row 1 stays empty: room for the tallest bar's value.
    .bars__plot {
      grid-row: 2;
      position: relative;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      width: 100%;
      border-bottom: 1px solid var(--color-border);
    }
    .bars__bar,
    .bars__projection {
      display: block;
      width: 60%;
      max-width: 32px;
      border-radius: var(--radius-control) var(--radius-control) 0 0;
      transition:
        height var(--duration-base) var(--ease),
        background-color var(--duration-fast) var(--ease);
    }
    .bars__bar {
      position: relative;
      background: var(--chart-6);
    }
    .bars__projection {
      position: absolute;
      bottom: 0;
      border: 1px dashed var(--color-ink-muted);
      border-bottom: 0;
    }
    // Cut off: a gap across the top of the bar, like a broken axis.
    .bars__column--capped .bars__bar::after {
      content: '';
      position: absolute;
      top: var(--space-2);
      right: -1px;
      left: -1px;
      height: 3px;
      background: var(--color-surface);
      transform: skewY(-12deg);
    }
    .bars__column--selected {
      color: var(--color-ink);
      font-weight: var(--weight-medium);

      .bars__bar {
        background: var(--color-accent);
      }
    }
  `,
})
export class MonthBars {
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  readonly bars = input.required<readonly MonthBar[]>();
  /** The usual month: drawn as a dashed line. */
  readonly usual = input<number | null>(null);

  /** The top of the scale: the largest month, or a bit above the second when the largest is far off. */
  private readonly max = computed(() => {
    const peaks = this.bars()
      .map((b) => Math.max(b.amount, b.projected ?? 0, 0))
      .sort((a, b) => b - a);
    const [largest = 0, second = 0] = peaks;
    const rest = Math.max(second, this.usual() ?? 0);
    return second > 0 && largest > OUTLIER_RATIO * rest
      ? rest * OUTLIER_HEADROOM
      : Math.max(largest, rest);
  });

  protected readonly hasSublabels = computed(() => this.bars().some((b) => b.sublabel));

  protected readonly rows = computed(() => {
    const max = this.max();
    const bars = this.bars();
    // `16,6` (thousands; the caller names the unit) or whole złoty when every month is below 1000.
    const thousands = monthBarsInThousands(bars);
    const format = new Intl.NumberFormat(this.locale, {
      minimumFractionDigits: thousands ? 1 : 0,
      maximumFractionDigits: thousands ? 1 : 0,
    });
    const height = (amount: number) =>
      max > 0 ? Math.min((Math.max(amount, 0) / max) * 100, 100) : 0;
    return bars.map((bar) => {
      const projectedHeight =
        bar.projected !== undefined && bar.projected !== null && bar.projected > bar.amount
          ? height(bar.projected)
          : null;
      const barHeight = height(bar.amount);
      return {
        ...bar,
        compact: format.format(thousands ? bar.amount / 1000 : bar.amount),
        height: barHeight,
        projectedHeight,
        top: Math.max(barHeight, projectedHeight ?? 0),
        capped: max > 0 && bar.amount > max,
      };
    });
  });

  protected readonly usualHeight = computed(() => {
    const usual = this.usual();
    const max = this.max();
    return usual === null || max <= 0 ? null : (usual / max) * 100;
  });

  /** Months past the left or right edge: that edge fades. */
  protected readonly moreBefore = signal(false);
  protected readonly moreAfter = signal(false);

  private readonly selectedIndex = computed(() => this.bars().findIndex((b) => b.selected));
  private scrolledOnce = false;

  constructor() {
    // Bring the selected month into view: at once on the first render, smoothly afterwards.
    afterRenderEffect(() => {
      const index = this.selectedIndex();
      const scroller = this.scroller().nativeElement;
      const column = scroller.querySelectorAll<HTMLElement>('.bars__column')[index];
      if (!column) {
        this.measureScroll();
        return;
      }
      const left = column.offsetLeft - (scroller.clientWidth - column.offsetWidth) / 2;
      const visible =
        column.offsetLeft >= scroller.scrollLeft &&
        column.offsetLeft + column.offsetWidth <= scroller.scrollLeft + scroller.clientWidth;
      if (this.scrolledOnce && visible) {
        this.measureScroll();
        return;
      }
      const smooth = this.scrolledOnce && !prefersReducedMotion();
      if (typeof scroller.scrollTo === 'function') {
        scroller.scrollTo({ left: Math.max(left, 0), behavior: smooth ? 'smooth' : 'instant' });
      } else {
        scroller.scrollLeft = Math.max(left, 0);
      }
      this.scrolledOnce = true;
      this.measureScroll();
    });
  }

  protected measureScroll(): void {
    const scroller = this.scroller().nativeElement;
    // A pixel of slack: scroll positions are fractional on high-density screens.
    this.moreBefore.set(scroller.scrollLeft > 1);
    this.moreAfter.set(scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1);
  }

  /** A tick under the finger, as a native picker gives. */
  protected select(): void {
    haptic.tick();
  }

  /** Left/right arrows select the neighbouring month. */
  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    const columns = [
      ...this.host.nativeElement.querySelectorAll<HTMLAnchorElement>('.bars__column'),
    ];
    const current = columns.indexOf(document.activeElement as HTMLAnchorElement);
    if (current < 0) {
      return;
    }
    const next = columns[current + (event.key === 'ArrowLeft' ? -1 : 1)];
    if (next) {
      event.preventDefault();
      next.focus();
      next.click();
    }
  }
}
