import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { translocoTesting } from '../../shared/testing';
import { Snackbar } from '../../shared/ui/snackbar';
import { AppUpdates, isChunkLoadError } from './app-updates';

describe('AppUpdates', () => {
  const versionUpdates = new Subject<VersionEvent>();
  const activateUpdate = vi.fn(async () => true);

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [translocoTesting],
      providers: [
        provideRouter([]),
        {
          provide: SwUpdate,
          useValue: {
            isEnabled: true,
            versionUpdates,
            unrecoverable: new Subject(),
            activateUpdate,
            checkForUpdate: vi.fn(async () => false),
          },
        },
      ],
    });
  });

  it('offers a reload when a new version is ready, until it is used', async () => {
    const updates = TestBed.inject(AppUpdates);
    const reload = vi.fn();
    updates.reload = reload;
    updates.start();

    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'a' },
      latestVersion: { hash: 'b' },
    });
    const message = TestBed.inject(Snackbar).message();
    expect(message?.text).toBe('Jest nowa wersja aplikacji.');
    expect(message?.actionLabel).toBe('Odśwież');
    expect(message?.persistent).toBe(true);

    TestBed.inject(Snackbar).act();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(activateUpdate).toHaveBeenCalled();
  });

  it('recognises a lazy route whose code is gone', () => {
    expect(
      isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: x.js')),
    ).toBe(true);
    expect(isChunkLoadError(new Error('Something else'))).toBe(false);
  });
});
