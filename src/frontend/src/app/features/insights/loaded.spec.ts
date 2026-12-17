import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, NEVER, Observable, Subject, throwError } from 'rxjs';
import { Connectivity } from '../../core/pwa/connectivity';
import { translocoTesting } from '../../shared/testing';
import { Snackbar } from '../../shared/ui/snackbar';
import { Loaded, loadOn } from './loaded';

describe('loadOn', () => {
  function setup(load: (month: string) => Observable<string>) {
    const month = new BehaviorSubject('2026-09');
    const retry = new Subject<void>();
    @Component({ template: '' })
    class Host {
      readonly state = loadOn(month, retry, load);
    }
    TestBed.configureTestingModule({ imports: [translocoTesting] });
    const host = TestBed.createComponent(Host).componentInstance;
    return { month, retry, state: () => host.state() as Loaded<string> };
  }

  it('starts in loading, then shows the data', () => {
    const responses = new Subject<string>();
    const { state } = setup(() => responses);
    expect(state()).toEqual({ status: 'loading' });
    responses.next('wrzesień');
    expect(state()).toEqual({ status: 'ready', data: 'wrzesień', refreshing: false });
  });

  it('keeps the shown data while the next month loads', () => {
    const responses: Record<string, Subject<string>> = {
      '2026-09': new Subject(),
      '2026-08': new Subject(),
    };
    const { month, state } = setup((m) => responses[m]);
    responses['2026-09'].next('wrzesień');

    month.next('2026-08');
    expect(state()).toEqual({ status: 'ready', data: 'wrzesień', refreshing: true });
    responses['2026-08'].next('sierpień');
    expect(state()).toEqual({ status: 'ready', data: 'sierpień', refreshing: false });
  });

  it('keeps the shown data when a reload fails, and says so', () => {
    let fail = false;
    const { retry, state } = setup(() =>
      fail ? throwError(() => new Error('offline')) : new BehaviorSubject('wrzesień'),
    );
    const snackbar = TestBed.inject(Snackbar);
    fail = true;
    retry.next();
    expect(state()).toEqual({ status: 'ready', data: 'wrzesień', refreshing: false });
    expect(snackbar.message()?.text).toBe('Nie udało się odświeżyć danych.');
    snackbar.dismiss();
  });

  it('shows an error when nothing has loaded yet', () => {
    const { state } = setup(() => throwError(() => new Error('offline')));
    expect(state()).toEqual({ status: 'error' });
  });

  it('loads again when the app asks pages to refresh', () => {
    let calls = 0;
    setup(() => {
      calls++;
      return NEVER;
    });
    TestBed.inject(Connectivity).refresh();
    expect(calls).toBe(2);
  });
});
