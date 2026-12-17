import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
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

/**
 * A bar chart of monthly spending from a zero baseline, with an optional dashed line at the usual
 * month. Each bar is directly labelled (compact amount) and, with a link, selects its month in
 * place (`replaceUrl`, so Back leaves the screen instead of replaying months). The window doesn't
 * move when the selection does: the chart scrolls sideways and brings the selected month into view.
 * Heights animate when the numbers change; arrow keys move the selection.
 */
@Component({
  selector: 'app-month-bars',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'onKey($event)' },
  template: `
    <div class="scroller" #scroller>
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
            [routerLink]="bar.link ?? null"
            [queryParams]="bar.queryParams"
            [replaceUrl]="true"
            (click)="select()"
            [attr.aria-label]="bar.description"
            [attr.aria-current]="bar.selected ? 'date' : null"
          >
            <span class="bars__value numeric" aria-hidden="true">{{ bar.compact }}</span>
            <span class="bars__plot" aria-hidden="true">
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
      // Bars fade out at the edges, a hint that the strip scrolls.
      mask-image: linear-gradient(
        to right,
        transparent,
        currentColor var(--space-4),
        currentColor calc(100% - var(--space-4)),
        transparent
      );

      &::-webkit-scrollbar {
        display: none;
      }
    }
    .bars {
      --plot-height: 96px;
      --value-height: 20px;
      --label-height: 20px;
      position: relative;
      display: grid;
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
    .bars__value,
    .bars__label {
      font-size: var(--text-meta);
      line-height: var(--value-height);
      white-space: nowrap;
    }
    .bars__label {
      display: grid;
      justify-items: center;
      align-content: start;
    }
    .bars__sublabel {
      line-height: 1.2;
      color: var(--color-ink-subtle);
    }
    .bars__plot {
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

  private readonly max = computed(() =>
    Math.max(this.usual() ?? 0, ...this.bars().map((b) => Math.max(b.amount, b.projected ?? 0)), 0),
  );

  protected readonly hasSublabels = computed(() => this.bars().some((b) => b.sublabel));

  protected readonly rows = computed(() => {
    const max = this.max();
    // `4,2 tys.` for thousands, whole złoty below.
    const compact = new Intl.NumberFormat(this.locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    const whole = new Intl.NumberFormat(this.locale, { maximumFractionDigits: 0 });
    const height = (amount: number) => (max > 0 ? (Math.max(amount, 0) / max) * 100 : 0);
    return this.bars().map((bar) => ({
      ...bar,
      compact: (Math.abs(bar.amount) >= 1000 ? compact : whole).format(bar.amount),
      height: height(bar.amount),
      projectedHeight:
        bar.projected !== undefined && bar.projected !== null && bar.projected > bar.amount
          ? height(bar.projected)
          : null,
    }));
  });

  protected readonly usualHeight = computed(() => {
    const usual = this.usual();
    const max = this.max();
    return usual === null || max <= 0 ? null : (usual / max) * 100;
  });

  private readonly selectedIndex = computed(() => this.bars().findIndex((b) => b.selected));
  private scrolledOnce = false;

  constructor() {
    // Bring the selected month into view: at once on the first render, smoothly afterwards.
    afterRenderEffect(() => {
      const index = this.selectedIndex();
      const scroller = this.scroller().nativeElement;
      const column = scroller.querySelectorAll<HTMLElement>('.bars__column')[index];
      if (!column) {
        return;
      }
      const left = column.offsetLeft - (scroller.clientWidth - column.offsetWidth) / 2;
      const visible =
        column.offsetLeft >= scroller.scrollLeft &&
        column.offsetLeft + column.offsetWidth <= scroller.scrollLeft + scroller.clientWidth;
      if (this.scrolledOnce && visible) {
        return;
      }
      const smooth = this.scrolledOnce && !prefersReducedMotion();
      if (typeof scroller.scrollTo === 'function') {
        scroller.scrollTo({ left: Math.max(left, 0), behavior: smooth ? 'smooth' : 'instant' });
      } else {
        scroller.scrollLeft = Math.max(left, 0);
      }
      this.scrolledOnce = true;
    });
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
