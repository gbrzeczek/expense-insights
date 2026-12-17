import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BottomSheet, dimmed } from './bottom-sheet';

@Component({
  imports: [BottomSheet],
  template: `
    @if (open()) {
      <app-bottom-sheet [labelledBy]="'title'" [closeLabel]="label" (closed)="closed()">
        <h2 id="title">{{ label }}</h2>
        <button type="button">{{ label }}</button>
      </app-bottom-sheet>
    }
  `,
})
class Host {
  readonly open = signal(true);
  readonly label = 'Zamknij';
  closes = 0;
  closed(): void {
    this.closes++;
    this.open.set(false);
  }
}

describe('BottomSheet', () => {
  let meta: HTMLMetaElement;

  beforeEach(() => {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#f3ebdd';
    document.head.append(meta);
  });

  afterEach(() => meta.remove());

  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture;
  }

  it('is a labelled modal dialog that locks the page and dims the status bar', async () => {
    const fixture = await render();
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('[role=dialog]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('title');
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(meta.content).toBe(dimmed('#f3ebdd'));

    fixture.componentInstance.open.set(false);
    await fixture.whenStable();
    expect(document.documentElement.style.overflow).toBe('');
    expect(meta.content).toBe('#f3ebdd');
  });

  it('closes on Esc and on the scrim', async () => {
    const fixture = await render();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(fixture.componentInstance.closes).toBe(1);

    fixture.componentInstance.open.set(true);
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.sheet__backdrop')!
      .click();
    await fixture.whenStable();
    expect(fixture.componentInstance.closes).toBe(2);
  });

  it('darkens a colour by the scrim', () => {
    expect(dimmed('#ffffff')).toBe('#999999');
    expect(dimmed('not a colour')).toBe('not a colour');
  });
});
