import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { map, Subject } from 'rxjs';
import { CategoriesStore } from '../../core/categories/categories.store';
import { DisplayDatePipe } from '../../shared/format/display-date.pipe';
import { MoneyPipe } from '../../shared/format/money.pipe';
import { CategoryBreakdown, CategoryShare } from '../../shared/ui/category-breakdown';
import { InsightCard } from '../../shared/ui/insight-card';
import { MonthBar, MonthBars } from '../../shared/ui/month-bars';
import { Swipe, SwipeDirection } from '../../shared/ui/swipe';
import { InsightText } from './insight-text';
import { InsightsApi } from './insights.api';
import { Overview, UNCLASSIFIED } from './insights.models';
import { isRefreshing, loadOn } from './loaded';
import { monthBars, monthBarsUnit } from './month-bars-data';
import { MonthSwitcher, neighbour } from './month-switcher';
import { TopBar } from '../../shared/ui/top-bar';
import { Skeleton } from '../../shared/ui/skeleton';

/**
 * Przegląd: one headline for the month against the personal baseline, the recent months, three or
 * four ranked insight cards, the categories, and upcoming recurring payments. Every number links to
 * the transactions behind it.
 */
@Component({
  selector: 'app-overview-page',
  imports: [
    Skeleton,
    TopBar,
    TranslocoDirective,
    RouterLink,
    MoneyPipe,
    DisplayDatePipe,
    CategoryBreakdown,
    InsightCard,
    MonthBars,
    MonthSwitcher,
    Swipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './overview-page.html',
  styleUrl: './overview-page.scss',
})
export class OverviewPage {
  private readonly api = inject(InsightsApi);
  private readonly transloco = inject(TranslocoService);
  private readonly locale = inject(LOCALE_ID);
  private readonly router = inject(Router);
  protected readonly text = inject(InsightText);
  protected readonly categories = inject(CategoriesStore);
  protected readonly unclassified = UNCLASSIFIED;

  private readonly retry$ = new Subject<void>();
  protected readonly state = loadOn(
    inject(ActivatedRoute).queryParamMap.pipe(map((p) => p.get('month'))),
    this.retry$,
    (month) => this.api.overview(month),
  );
  protected readonly overview = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? state.data : null;
  });
  protected readonly refreshing = computed(() => isRefreshing(this.state()));
  /** "Październik 2026" for the top bar once the header has scrolled away. */
  protected readonly monthTitle = computed(() => {
    const month = this.overview()?.month;
    if (!month) {
      return '';
    }
    const name = this.text.monthName(month);
    return name.charAt(0).toLocaleUpperCase(this.locale) + name.slice(1);
  });

  /** The month's one headline: how it compares with the usual. */
  protected readonly headline = computed(() => {
    const o = this.overview();
    if (!o?.month) {
      return '';
    }
    const params = {
      inMonth: this.text.inMonth(o.month, true),
      day: o.through ? this.text.dayOfMonth(o.through) : '',
      percent: this.text.percent(o.usual?.change ?? null),
    };
    if (!o.usual) {
      return this.transloco.translate('insights.headline.noBaseline', {
        inMonth: this.text.inMonth(o.month),
      });
    }
    const change = o.usual.change ?? 0;
    const direction =
      Math.round(Math.abs(change) * 100) === 0 ? 'same' : change > 0 ? 'up' : 'down';
    const key = o.usual.byDay
      ? `insights.headline.byDay.${direction}`
      : `insights.headline.${direction}`;
    return this.transloco.translate(key, params);
  });

  protected readonly insights = computed(() => {
    const o = this.overview();
    // The category names come from the store; read it so the cards update once it loads.
    this.categories.all();
    return o?.month ? o.insights.map((i) => this.text.describe(i, o.month!, o.currency)) : [];
  });

  protected readonly bars = computed((): MonthBar[] => {
    const o = this.overview();
    if (!o?.month) {
      return [];
    }
    return monthBars(o.history, {
      selected: o.month,
      currency: o.currency,
      projected: o.usual?.byDay ? o.projected : null,
      link: '/overview',
      locale: this.locale,
      text: this.text,
      transloco: this.transloco,
    });
  });

  /** `w tys. zł` next to the chart's title when the bars are labelled in thousands. */
  protected readonly barsUnit = computed(() => {
    const data = this.overview();
    return data ? monthBarsUnit(this.bars(), data.currency, this.locale, this.transloco) : null;
  });

  /** A usual month for the chart's line: only for a complete month (a partial one is compared by day). */
  protected readonly usualMonth = computed(() => {
    const usual = this.overview()?.usual;
    return usual && !usual.byDay ? usual.amount : null;
  });

  protected readonly categoryShares = computed((): CategoryShare[] => {
    const o = this.overview();
    if (!o?.month) {
      return [];
    }
    return o.categories.map((c) =>
      c.categoryId === null
        ? {
            name: this.transloco.translate('insights.unclassified'),
            amount: c.amount,
            colorIndex: 6,
            link: '/overview/transactions',
            queryParams: { month: o.month, category: UNCLASSIFIED },
          }
        : {
            name: this.categories.label(c.categoryId),
            amount: c.amount,
            colorIndex: this.categories.colorIndex(c.categoryId),
            link: `/overview/categories/${c.categoryId}`,
            queryParams: { month: o.month },
          },
    );
  });

  constructor() {
    this.categories.load().catch(() => undefined);
  }

  /** A swipe on the header moves to the neighbouring month. */
  protected swipe(direction: SwipeDirection, o: Overview): void {
    const month = o.month
      ? neighbour(o.month, direction, o.earliestMonth ?? o.month, o.latestMonth ?? o.month)
      : null;
    if (month) {
      void this.router.navigate([], {
        queryParams: { month },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  protected reload(): void {
    this.retry$.next();
  }
}
