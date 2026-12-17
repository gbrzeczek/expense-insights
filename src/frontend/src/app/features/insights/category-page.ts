import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { combineLatest, map, Subject } from 'rxjs';
import { CategoriesStore } from '../../core/categories/categories.store';
import { MoneyPipe } from '../../shared/format/money.pipe';
import { MonthBar, MonthBars } from '../../shared/ui/month-bars';
import { Swipe, SwipeDirection } from '../../shared/ui/swipe';
import { SummaryCard } from '../../shared/ui/summary-card';
import { InsightText } from './insight-text';
import { InsightsApi } from './insights.api';
import { CategoryDetail } from './insights.models';
import { isRefreshing, loadOn } from './loaded';
import { monthBars, monthBarsUnit } from './month-bars-data';
import { MonthSwitcher, neighbour } from './month-switcher';
import { TopBar } from '../../shared/ui/top-bar';
import { Skeleton } from '../../shared/ui/skeleton';

/** Kategoria: the month against the usual, the trend, and the merchants behind it. */
@Component({
  selector: 'app-category-page',
  imports: [
    Skeleton,
    TopBar,
    TranslocoDirective,
    RouterLink,
    MoneyPipe,
    MonthBars,
    MonthSwitcher,
    SummaryCard,
    Swipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-page.html',
  styleUrl: './category-page.scss',
})
export class CategoryPage {
  private readonly api = inject(InsightsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly locale = inject(LOCALE_ID);
  protected readonly text = inject(InsightText);
  protected readonly categories = inject(CategoriesStore);

  private readonly retry$ = new Subject<void>();
  protected readonly state = loadOn(
    combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
      map(([params, query]) => ({ id: params.get('id') ?? '', month: query.get('month') })),
    ),
    this.retry$,
    ({ id, month }) => this.api.category(id, month),
  );
  protected readonly detail = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? state.data : null;
  });

  protected readonly name = computed(() => {
    const id = this.detail()?.categoryId ?? this.route.snapshot.paramMap.get('id');
    return this.categories.label(id);
  });

  protected readonly bars = computed((): MonthBar[] => {
    const d = this.detail();
    if (!d?.month) {
      return [];
    }
    return monthBars(d.trend, {
      selected: d.month,
      currency: d.currency,
      projected: null,
      link: `/overview/categories/${d.categoryId}`,
      locale: this.locale,
      text: this.text,
      transloco: this.transloco,
    });
  });

  /** `w tys. zł` next to the chart's title when the bars are labelled in thousands. */
  protected readonly barsUnit = computed(() => {
    const data = this.detail();
    return data ? monthBarsUnit(this.bars(), data.currency, this.locale, this.transloco) : null;
  });

  protected readonly refreshing = computed(() => isRefreshing(this.state()));

  /** A swipe on the header moves to the neighbouring month. */
  protected swipe(direction: SwipeDirection, d: CategoryDetail): void {
    const month = d.month
      ? neighbour(d.month, direction, d.earliestMonth ?? d.month, d.latestMonth ?? d.month)
      : null;
    if (month) {
      void this.router.navigate([], {
        queryParams: { month },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  constructor() {
    this.categories.load().catch(() => undefined);
  }

  protected payments(count: number): string {
    return this.transloco.translate(`insights.category.payments.${this.text.plural(count)}`, {
      count,
    });
  }

  protected reload(): void {
    this.retry$.next();
  }
}
