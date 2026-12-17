import { formatDate, formatPercent } from '@angular/common';
import { inject, Injectable, LOCALE_ID } from '@angular/core';
import { Params } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { CategoriesStore } from '../../core/categories/categories.store';
import { formatMoney } from '../../shared/format/money.pipe';
import { InsightBar, InsightRow } from '../../shared/ui/insight-list';
import { pluralCategory } from '../import/plural';
import { Insight, UNCLASSIFIED } from './insights.models';

/**
 * Words insights and month phrases through i18n templates (with Polish plural forms). It only
 * formats numbers the backend computed: amounts, percentages and counts are never derived here.
 */
@Injectable({ providedIn: 'root' })
export class InsightText {
  private readonly transloco = inject(TranslocoService);
  private readonly categories = inject(CategoriesStore);
  private readonly locale = inject(LOCALE_ID);

  /** An insight as a row: mark, observation, key numbers, comparison bars, where its numbers lead. */
  describe(insight: Insight, month: string, currency: string): InsightRow {
    const t = (key: string, params: Record<string, unknown> = {}) =>
      this.transloco.translate<string>(`insights.insight.${key}`, params);
    const compare = (key: string) => this.transloco.translate<string>(`insights.compare.${key}`);
    const money = (amount: number | null) => formatMoney(amount, this.locale, currency);
    const values = {
      merchant: insight.merchant ?? '',
      amount: money(insight.amount),
      usual: money(insight.usual),
      soFar: money(insight.soFar),
      lastYear: money(insight.lastYear),
      yearly: money(insight.yearly),
      percent: this.percent(insight.change),
      count: insight.count ?? 0,
      usualCount: insight.usualCount ?? 0,
      cadence: this.transloco.translate<string>(`insights.cadence.${insight.cadenceDays}`),
    };
    const up = insight.direction === 'up';
    const category = insight.categoryId ? this.categories.label(insight.categoryId) : '';
    const colorIndex = insight.categoryId ? this.categories.colorIndex(insight.categoryId) : 6;
    // Bars only for the amounts the backend sent; a missing one is left out, never guessed.
    const bars = (...items: [string, number | null, boolean?][]): InsightBar[] =>
      items
        .filter((item): item is [string, number, boolean?] => item[1] !== null)
        .map(([label, amount, current]) => ({ label, amount, current: current ?? false }));
    const thisMonth = formatDate(`${month}-01`, 'LLLL', this.locale);
    const transactions = (params: Params) => ({
      action: this.transloco.translate<string>('insights.showTransactions'),
      link: '/overview/transactions',
      queryParams: { month, ...params },
    });

    switch (insight.type) {
      case 'categoryChange': {
        const evidence =
          insight.change === null
            ? t('categoryChange.evidence.fromZero', values)
            : t(`categoryChange.evidence.${insight.direction}`, values);
        const lastYear =
          insight.lastYear === null
            ? ''
            : ` ${t(`categoryChange.lastYear.${insight.direction}`, values)}`;
        return {
          mark: up ? 'changeUp' : 'changeDown',
          colorIndex,
          overline: category,
          headline: t(`categoryChange.${insight.direction}`),
          summary:
            insight.change === null
              ? t('categoryChange.summary.fromZero', values)
              : t('categoryChange.summary.compared', values),
          evidence: evidence + lastYear,
          bars: bars(
            [thisMonth, insight.amount, true],
            [compare('usual'), insight.usual],
            [compare('lastYear'), insight.lastYear],
          ),
          ...transactions({ category: insight.categoryId }),
        };
      }
      case 'pace':
        return {
          mark: up ? 'paceUp' : 'paceDown',
          colorIndex: 6,
          overline: t('pace.overline'),
          headline: t(`pace.${insight.direction}`),
          summary: t('pace.summary', values),
          evidence: t('pace.evidence', values),
          bars: bars(
            [compare('soFar'), insight.soFar],
            [compare('forecast'), insight.amount, true],
            [compare('usual'), insight.usual],
          ),
          ...transactions({}),
        };
      case 'largePayment':
        return {
          mark: 'largePayment',
          colorIndex,
          overline: category,
          headline: t('largePayment.headline', values),
          summary: t('largePayment.summary', values),
          evidence: t('largePayment.evidence', values),
          bars: bars(
            [compare('payment'), insight.amount, true],
            [compare('usualPayment'), insight.usual],
          ),
          ...transactions({ category: insight.categoryId, merchant: insight.merchantKey }),
        };
      case 'frequentSmall':
        return {
          mark: 'frequentSmall',
          colorIndex,
          overline: category,
          headline: t('frequentSmall.headline', values),
          summary: t(`frequentSmall.summary.${this.plural(values.count)}`, values),
          evidence: t(`frequentSmall.evidence.${this.plural(values.count)}`, values),
          bars: bars([thisMonth, insight.amount, true], [compare('usual'), insight.usual]),
          ...transactions({ merchant: insight.merchantKey }),
        };
      case 'newSubscription': {
        // Paid once a year: "co rok, czyli … rocznie" would say the same amount twice.
        const yearly = (insight.cadenceDays ?? 0) >= 365;
        return {
          mark: 'newSubscription',
          colorIndex,
          overline: category,
          headline: t('newSubscription.headline', values),
          summary: t('newSubscription.summary', values),
          evidence: t(
            yearly ? 'newSubscription.evidenceYearly' : 'newSubscription.evidence',
            values,
          ),
          detail: yearly ? undefined : t('newSubscription.detail', values),
          bars: [],
          action: this.transloco.translate<string>('insights.showSubscriptions'),
          link: '/overview/subscriptions',
          queryParams: {},
        };
      }
      case 'subscriptionPriceChange':
        return {
          mark: up ? 'priceUp' : 'priceDown',
          colorIndex,
          overline: category,
          headline: t('subscriptionPriceChange.headline', values),
          summary: t('subscriptionPriceChange.summary', values),
          evidence: t(`subscriptionPriceChange.evidence.${insight.direction}`, values),
          bars: bars([compare('now'), insight.amount, true], [compare('before'), insight.usual]),
          ...transactions({ merchant: insight.merchantKey }),
        };
      case 'uncategorized':
        return {
          mark: 'uncategorized',
          colorIndex: 6,
          overline: t('uncategorized.overline'),
          headline: t(`uncategorized.headline.${this.plural(values.count)}`, values),
          summary: t('uncategorized.summary', values),
          evidence: t('uncategorized.evidence', values),
          bars: [],
          ...transactions({ category: UNCLASSIFIED }),
          action: t('uncategorized.action'),
        };
    }
  }

  /** `październik 2026`. */
  monthName(month: string): string {
    return formatDate(`${month}-01`, 'LLLL yyyy', this.locale);
  }

  /** `w październiku` (`W październiku` with `capitalized`). */
  inMonth(month: string, capitalized = false): string {
    const phrase = this.transloco.translate<string>(
      `insights.months.in.${Number(month.slice(5, 7))}`,
    );
    return capitalized ? phrase.charAt(0).toLocaleUpperCase(this.locale) + phrase.slice(1) : phrase;
  }

  /** `28 października`. */
  dayOfMonth(date: string): string {
    return formatDate(date, 'd MMMM', this.locale);
  }

  /** A change ratio as an unsigned whole percent (`8%`); the wording carries the direction. */
  percent(change: number | null): string {
    return change === null ? '' : formatPercent(Math.abs(change), this.locale, '1.0-0');
  }

  plural(count: number): Intl.LDMLPluralRule {
    return pluralCategory(count, this.locale);
  }
}
