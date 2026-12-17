import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** Shapes a screen's skeleton is built from. */
export type SkeletonShape = 'title' | 'amount' | 'line' | 'short' | 'card' | 'row';

/**
 * Placeholder blocks in the layout's shape while the first data loads, so the screen doesn't jump
 * when it arrives. A soft pulse (none under reduced motion); screen readers hear "Wczytywanie…".
 */
@Component({
  selector: 'app-skeleton',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="skeleton" role="status" *transloco="let t">
      <span class="visually-hidden">{{ t('common.loading') }}</span>
      @for (shape of shapes(); track $index) {
        <span class="skeleton__block skeleton__block--{{ shape }}" aria-hidden="true"></span>
      }
    </div>
  `,
  styles: `
    .skeleton {
      display: grid;
      gap: var(--space-4);
    }
    .skeleton__block {
      display: block;
      border-radius: var(--radius-control);
      background: color-mix(in srgb, var(--color-border) 55%, transparent);
      animation: skeleton-pulse 1.4s ease-in-out infinite;
    }
    .skeleton__block--title {
      width: 85%;
      height: 64px;
    }
    .skeleton__block--amount {
      width: 55%;
      height: 44px;
    }
    .skeleton__block--line {
      width: 100%;
      height: 16px;
    }
    .skeleton__block--short {
      width: 40%;
      height: 16px;
    }
    .skeleton__block--card {
      width: 100%;
      height: 180px;
      border-radius: var(--radius-card);
    }
    .skeleton__block--row {
      width: 100%;
      height: 56px;
    }
    @keyframes skeleton-pulse {
      50% {
        opacity: 0.5;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .skeleton__block {
        animation: none;
      }
    }
  `,
})
export class Skeleton {
  readonly shapes = input.required<readonly SkeletonShape[]>();
}
