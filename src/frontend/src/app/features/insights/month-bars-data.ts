import { formatDate } from '@angular/common';
import { TranslocoService } from '@jsverse/transloco';
import { formatMoney } from '../../shared/format/money.pipe';
import { MonthBar } from '../../shared/ui/month-bars';
import { InsightText } from './insight-text';
import { MonthTotal } from './insights.models';

export interface MonthBarsOptions {
  /** `yyyy-MM`. */
  readonly selected: string;
  readonly currency: string;
  /** The selected month's projected total while it is in progress. */
  readonly projected: number | null;
  /** Where a bar leads; the month goes in `?month=`. */
  readonly link: string;
  readonly locale: string;
  readonly text: InsightText;
  readonly transloco: TranslocoService;
}

/** The months of the API's history as chart bars: label, year under January, header text, spoken description. */
export function monthBars(months: readonly MonthTotal[], options: MonthBarsOptions): MonthBar[] {
  const { selected, currency, locale, text, transloco } = options;
  return months.map((m, index) => {
    const isSelected = m.month === selected;
    return {
      label: formatDate(`${m.month}-01`, 'LLL', locale).replace('.', ''),
      sublabel: index === 0 || m.month.endsWith('-01') ? m.month.slice(0, 4) : undefined,
      description: transloco.translate(
        m.isComplete ? 'insights.historyBar' : 'insights.historyBarPartial',
        { month: text.monthName(m.month), amount: formatMoney(m.spent, locale, currency) },
      ),
      name: formatDate(`${m.month}-01`, 'LLLL', locale),
      total: formatMoney(m.spent, locale, currency),
      amount: m.spent,
      selected: isSelected,
      partial: !m.isComplete,
      projected: isSelected && !m.isComplete ? options.projected : null,
      link: options.link,
      queryParams: { month: m.month },
    };
  });
}
