import { DatePipe } from '@angular/common';
import { HttpErrorResponse, HttpEventType, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { isUnreachable } from '../../core/pwa/offline-cache';
import { takeSharedStatement } from '../../core/pwa/shared-statement';
import { DisplayDatePipe } from '../../shared/format/display-date.pipe';
import { ImportApi, IMPORTS_URL } from './import.api';
import { FAILURE_CODES, FailureCode, ImportBatch, MAX_FILE_SIZE } from './import.models';
import { ImportSummaryPipe } from './import.pipes';
import { ImportResult } from './import-result';
import { TopBar } from '../../shared/ui/top-bar';

type UploadState =
  | { kind: 'idle' }
  | { kind: 'uploading'; name: string; percent: number }
  | { kind: 'processing'; name: string }
  | { kind: 'done'; batch: ImportBatch }
  | { kind: 'failed'; code: FailureCode; detail?: string };

/**
 * Upload an ING statement (picked here or shared from another app), see what the import did, and
 * the earlier imports.
 */
@Component({
  selector: 'app-import-page',
  imports: [TopBar, TranslocoDirective, DatePipe, DisplayDatePipe, ImportResult, ImportSummaryPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-page.html',
  styleUrl: './import-page.scss',
})
export class ImportPage {
  private readonly api = inject(ImportApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly accept = '.csv,text/csv';
  protected readonly state = signal<UploadState>({ kind: 'idle' });
  protected readonly history = httpResource<ImportBatch[]>(() => IMPORTS_URL, { defaultValue: [] });

  protected readonly uploading = computed(() => {
    const s = this.state();
    return s.kind === 'uploading' ? s : null;
  });
  protected readonly processing = computed(() => {
    const s = this.state();
    return s.kind === 'processing' ? s : null;
  });
  protected readonly failure = computed(() => {
    const s = this.state();
    return s.kind === 'failed' ? { code: s.code, detail: s.detail ?? null } : null;
  });
  protected readonly result = computed(() => {
    const s = this.state();
    return s.kind === 'done' ? s.batch : null;
  });
  protected readonly isBusy = computed(
    () => this.uploading() !== null || this.processing() !== null,
  );

  constructor() {
    // A statement shared from another app (Android share sheet, public/sw.js) is uploaded at once.
    if (this.route.snapshot.queryParamMap.get('shared') !== null) {
      void takeSharedStatement().then((file) => {
        void this.router.navigate([], { queryParams: {}, replaceUrl: true });
        if (file) {
          this.upload(file);
        }
      });
    }
  }

  protected onFileSelected(input: HTMLInputElement): void {
    const file = input.files?.[0];
    // Reset so picking the same file again still fires `change`.
    input.value = '';
    if (file) {
      this.upload(file);
    }
  }

  private upload(file: File): void {
    if (file.size > MAX_FILE_SIZE) {
      this.state.set({ kind: 'failed', code: 'fileTooLarge' });
      return;
    }

    this.state.set({ kind: 'uploading', name: file.name, percent: 0 });
    const subscription = this.api.upload(file).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress) {
          const percent = event.total ? Math.round((event.loaded / event.total) * 100) : 0;
          this.state.set(
            percent >= 100
              ? { kind: 'processing', name: file.name }
              : { kind: 'uploading', name: file.name, percent },
          );
        } else if (event.type === HttpEventType.Response && event.body) {
          this.state.set({ kind: 'done', batch: event.body });
          this.history.reload();
        }
      },
      error: (error: unknown) => this.state.set({ kind: 'failed', ...failure(error) }),
    });
    this.destroyRef.onDestroy(() => subscription.unsubscribe());
  }
}

/**
 * What went wrong, in words the page knows. Anything else keeps its technical details (status and
 * the server's problem code, e.g. `HTTP 400 · antiforgery`), so the failure can be found in the
 * server's logs or the monitor's traffic view.
 */
export function failure(error: unknown): { code: FailureCode; detail?: string } {
  if (isUnreachable(error)) {
    return { code: 'unreachable' };
  }
  if (!(error instanceof HttpErrorResponse)) {
    return { code: 'unknown', detail: error instanceof Error ? error.name : String(error) };
  }
  const problem = error.error as { code?: unknown } | null;
  const code = typeof problem?.code === 'string' ? problem.code : null;
  const known = FAILURE_CODES.find((c) => c === code);
  if (known) {
    return { code: known };
  }
  return {
    code: 'unknown',
    detail: code ? `HTTP ${error.status} · ${code}` : `HTTP ${error.status}`,
  };
}
