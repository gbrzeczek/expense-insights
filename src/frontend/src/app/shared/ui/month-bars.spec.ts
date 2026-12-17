import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideLocale } from '../../core/i18n/i18n.providers';
import { MonthBars, monthBarsInThousands } from './month-bars';

describe('MonthBars', () => {
  it('scales bars from zero to the largest month or the usual line, labelled in thousands', async () => {
    TestBed.configureTestingModule({
      imports: [MonthBars],
      providers: [provideLocale(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(MonthBars);
    fixture.componentRef.setInput('bars', [
      {
        label: 'sie',
        description: 'sierpień',
        amount: 2500,
        link: '/overview',
        queryParams: { month: '2026-08' },
      },
      { label: 'wrz', description: 'wrzesień', amount: 820.4, selected: true },
    ]);
    fixture.componentRef.setInput('usual', 5000);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const heights = Array.from(
      el.querySelectorAll<HTMLElement>('.bars__bar'),
      (b) => b.style.height,
    );
    const values = Array.from(el.querySelectorAll('.bars__value'), (v) =>
      v.textContent?.replace(/\s/g, ' '),
    );
    const columns = el.querySelectorAll('.bars__column');

    expect(heights[0]).toBe('50%');
    expect(el.querySelector<HTMLElement>('.bars__usual')!.style.bottom).toBe('100%');
    expect(values).toEqual(['2,5', '0,8']);
    expect(el.querySelector<HTMLElement>('.bars__value')!.style.bottom).toBe('50%');
    expect(columns[0].getAttribute('aria-label')).toBe('sierpień');
    expect(columns[0].getAttribute('href')).toBe('/overview?month=2026-08');
    expect(columns[1].getAttribute('aria-current')).toBe('date');
  });

  it('outlines the projection of a month in progress above what is spent so far', async () => {
    TestBed.configureTestingModule({
      imports: [MonthBars],
      providers: [provideLocale(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(MonthBars);
    fixture.componentRef.setInput('bars', [
      { label: 'wrz', description: 'wrzesień', amount: 4000 },
      {
        label: 'paź',
        description: 'październik',
        amount: 2000,
        projected: 5000,
        partial: true,
        selected: true,
      },
    ]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const projections = el.querySelectorAll<HTMLElement>('.bars__projection');
    expect(projections).toHaveLength(1);
    expect(projections[0].style.height).toBe('100%');
    expect(el.querySelectorAll<HTMLElement>('.bars__bar')[1].style.height).toBe('40%');
  });

  it('labels whole złoty when every month is below a thousand', async () => {
    TestBed.configureTestingModule({
      imports: [MonthBars],
      providers: [provideLocale(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(MonthBars);
    fixture.componentRef.setInput('bars', [
      { label: 'sie', description: 'sierpień', amount: 640.5 },
      { label: 'wrz', description: 'wrzesień', amount: 820.4 },
    ]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const values = Array.from(el.querySelectorAll('.bars__value'), (v) => v.textContent?.trim());
    expect(values).toEqual(['641', '820']);
    expect(monthBarsInThousands([{ label: 'a', description: 'a', amount: 999 }])).toBe(false);
  });

  it('cuts off a month far above the rest instead of flattening the others', async () => {
    TestBed.configureTestingModule({
      imports: [MonthBars],
      providers: [provideLocale(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(MonthBars);
    fixture.componentRef.setInput('bars', [
      { label: 'kwi', description: 'kwiecień', amount: 26000 },
      { label: 'maj', description: 'maj', amount: 10000 },
      { label: 'cze', description: 'czerwiec', amount: 11500, selected: true },
    ]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const columns = el.querySelectorAll('.bars__column');
    const heights = Array.from(el.querySelectorAll<HTMLElement>('.bars__bar'), (b) =>
      parseFloat(b.style.height),
    );
    expect(columns[0].classList).toContain('bars__column--capped');
    expect(columns[2].classList).not.toContain('bars__column--capped');
    expect(heights[0]).toBe(100);
    // The second largest sits below the top, so the cut-off bar still reads as the tallest.
    expect(heights[2]).toBeCloseTo(100 / 1.15, 1);
    expect(el.querySelector('.bars__value')?.textContent?.trim()).toBe('26,0');
  });
});
