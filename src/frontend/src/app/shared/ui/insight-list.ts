import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { MoneyPipe } from '../format/money.pipe';
import { haptic } from '../platform';
import { InsightMark, InsightMarkKind } from './insight-mark';

/** One bar of an insight's comparison: this month against the usual, a year ago, the old price. */
export interface InsightBar {
  readonly label: string;
  /** Positive amount; formatted here, never computed. */
  readonly amount: number;
  /** The insight's own value (drawn in its colour); the rest are what it's compared with. */
  readonly current?: boolean;
}

/** An insight worded for a row; every number in it was computed by the backend. */
export interface InsightRow {
  readonly mark: InsightMarkKind;
  /** 1–6, see `--chart-n` tokens: the category's colour, 6 for none. */
  readonly colorIndex: number;
  /** The category, or what kind of insight it is when it has none. */
  readonly overline: string;
  /** The observation, in the editorial serif. */
  readonly headline: string;
  /** Its key numbers on one line, under the headline: `164,78 zł · zwykle 37,23 zł`. */
  readonly summary: string;
  /** The full evidence sentence, read to screen readers in place of the bars. */
  readonly evidence: string;
  /** Shown when opened if there are no bars: only what the summary doesn't say already. */
  readonly detail?: string;
  readonly bars: readonly InsightBar[];
  readonly action: string;
  readonly link: string;
  readonly queryParams: Params;
}

let nextId = 0;

/**
 * Ranked insights as compact rows in one card. A row opens in place to show its comparison bars
 * (or a line the summary doesn't already say) and a link to the numbers; one is open at a time, the top one to start
 * with. Opening eases the row's height (`--duration-expand`, off under reduced motion); nothing else
 * on the page jumps. Accordion pattern: each row's title is a heading holding the toggle button.
 */
@Component({
  selector: 'app-insight-list',
  imports: [InsightMark, MoneyPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="insights">
      @for (row of rows(); track $index) {
        <li class="insight" [class.insight--open]="row.open">
          <h3 class="insight__title">
            <button
              type="button"
              class="insight__toggle"
              data-pressable
              [attr.aria-expanded]="row.open"
              [attr.aria-controls]="id + '-' + $index"
              (click)="toggle($index)"
            >
              <app-insight-mark
                [kind]="row.mark"
                [style.color]="'var(--chart-' + row.colorIndex + ')'"
              />
              <span class="insight__text">
                @if (row.overline) {
                  <span class="insight__overline">{{ row.overline }}</span>
                }
                <span class="insight__headline">{{ row.headline }}</span>
                <span class="insight__summary numeric">{{ row.summary }}</span>
              </span>
              <svg class="insight__chevron" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
              </svg>
            </button>
          </h3>
          <div class="insight__body" [id]="id + '-' + $index">
            <div class="insight__clip">
              <div class="insight__detail">
                @if (row.scaled.length) {
                  <p class="visually-hidden">{{ row.evidence }}</p>
                  <dl class="compare numeric" aria-hidden="true">
                    @for (b of row.scaled; track b.label) {
                      <div class="compare__row" [class.compare__row--current]="b.current">
                        <dt>{{ b.label }}</dt>
                        <dd class="compare__track">
                          <span
                            class="compare__bar"
                            [style.width.%]="b.width"
                            [style.background]="
                              b.current ? 'var(--chart-' + row.colorIndex + ')' : null
                            "
                          ></span>
                        </dd>
                        <dd class="compare__amount">{{ b.amount | money: currency() }}</dd>
                      </div>
                    }
                  </dl>
                } @else if (row.detail) {
                  <p class="support numeric">{{ row.detail }}</p>
                }
                <a class="insight__action" [routerLink]="row.link" [queryParams]="row.queryParams">
                  {{ row.action }}
                </a>
              </div>
            </div>
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    .insights {
      margin: 0;
      padding: 0;
      list-style: none;
      background: var(--color-surface);
      border: var(--border);
      border-radius: var(--radius-card);
      overflow: hidden;
    }
    .insight + .insight {
      border-top: var(--border);
    }
    .insight__title {
      font: inherit;
    }
    .insight__toggle {
      display: flex;
      gap: var(--space-3);
      align-items: center;
      width: 100%;
      min-height: var(--touch-target);
      padding: var(--space-4);
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: background-color var(--duration-fast) var(--ease);

      &[data-pressed] {
        background: var(--color-bg);
      }
    }
    .insight__text {
      display: grid;
      flex: 1;
      gap: var(--space-1);
      min-width: 0;
    }
    .insight__overline {
      font-size: var(--text-meta);
      font-weight: var(--weight-medium);
      letter-spacing: var(--tracking-meta);
      text-transform: uppercase;
      color: var(--color-ink-muted);
    }
    .insight__headline {
      font-family: var(--font-editorial);
      font-size: var(--text-section);
      line-height: var(--leading-section);
      overflow-wrap: anywhere;
    }
    .insight__summary {
      font-size: var(--text-support);
      color: var(--color-ink-muted);
    }
    .insight__chevron {
      flex: none;
      width: 20px;
      height: 20px;
      fill: var(--color-ink-muted);
      transition: transform var(--duration-expand) var(--ease);
    }
    .insight--open .insight__chevron {
      transform: rotate(180deg);
    }
    // Height eases from 0 to its content (grid rows 0fr → 1fr). A closed row's content is hidden
    // once it has closed, so its link isn't reachable by Tab.
    .insight__body {
      display: grid;
      grid-template-rows: 0fr;
      visibility: hidden;
      transition:
        grid-template-rows var(--duration-expand) var(--ease),
        visibility 0s linear var(--duration-expand);
    }
    .insight--open .insight__body {
      grid-template-rows: 1fr;
      visibility: visible;
      transition:
        grid-template-rows var(--duration-expand) var(--ease),
        visibility 0s;
    }
    .insight__clip {
      min-height: 0;
      overflow: hidden;
    }
    // Lined up with the text, past the mark (40 px) and its gap.
    .insight__detail {
      display: grid;
      gap: var(--space-2);
      padding: 0 var(--space-4) var(--space-2) calc(var(--space-4) + 40px + var(--space-3));
      opacity: 0;
      transition: opacity var(--duration-base) var(--ease);
    }
    .insight--open .insight__detail {
      opacity: 1;
    }
    .compare {
      display: grid;
      gap: var(--space-2);
      margin: 0;
      font-size: var(--text-meta);
      color: var(--color-ink-muted);
    }
    .compare__row {
      display: grid;
      grid-template-columns: 7.5em 1fr auto;
      gap: var(--space-2);
      align-items: center;
    }
    .compare__row--current {
      color: var(--color-ink);
    }
    .compare__track {
      margin: 0;
    }
    .compare__bar {
      display: block;
      height: 8px;
      min-width: 2px;
      border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
      background: var(--color-ink-subtle);
      transition: width var(--duration-base) var(--ease);
    }
    .compare__amount {
      margin: 0;
      text-align: right;
    }
    .insight__action {
      display: inline-flex;
      align-items: center;
      justify-self: start;
      min-height: var(--touch-target);
      color: var(--color-accent-text);
      font-size: var(--text-support);
      font-weight: var(--weight-medium);
    }
  `,
})
export class InsightList {
  readonly insights = input.required<readonly InsightRow[]>();
  readonly currency = input('PLN');

  protected readonly id = `insight-${nextId++}`;

  /** The open row: the top one whenever the list changes (another month), -1 for none. */
  private readonly open = linkedSignal({ source: this.insights, computation: () => 0 });

  protected readonly rows = computed(() => {
    const open = this.open();
    return this.insights().map((row, index) => {
      // Bars from zero to the largest of the row's own amounts.
      const max = Math.max(...row.bars.map((b) => b.amount), 0);
      return {
        ...row,
        open: index === open,
        scaled: row.bars.map((b) => ({ ...b, width: max > 0 ? (b.amount / max) * 100 : 0 })),
      };
    });
  });

  protected toggle(index: number): void {
    haptic.tick();
    this.open.update((open) => (open === index ? -1 : index));
  }
}
