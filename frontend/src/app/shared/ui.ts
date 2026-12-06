/**
 * Small reusable building blocks of the Kakawet design system.
 * Each is a standalone component with signal inputs (`input()`), so a parent
 * can simply write <app-avatar [name]="..."/>.
 */
import { Component, computed, inject, input, OnDestroy, signal } from '@angular/core';
import { UiService } from '../core/ui.service';
import { STATUS_LABEL } from '../core/format';
import type { EventStatus } from '../core/models';

// ─── Logo ────────────────────────────────────────────────────────────────────
@Component({
  selector: 'app-logo',
  template: `
    <span class="inline-flex items-center gap-2">
      <svg viewBox="0 0 64 64" class="size-8 shrink-0" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#1a1233" />
        <rect x="14" y="28" width="36" height="24" rx="4" fill="#ef6355" />
        <rect x="11" y="20" width="42" height="10" rx="3" fill="#f5897d" />
        <rect x="29" y="20" width="6" height="32" fill="#f3c04a" />
        <path d="M32 20c-4-9-14-9-12-2 1 3 7 3 12 2zm0 0c4-9 14-9 12-2-1 3-7 3-12 2z" fill="#f3c04a" />
      </svg>
      <span class="font-display text-xl font-extrabold tracking-tight" [class.text-white]="light()">Kakawet</span>
    </span>
  `,
})
export class Logo {
  readonly light = input(false);
}

// ─── Avatar ──────────────────────────────────────────────────────────────────
const AVATAR_COLORS = ['bg-ember-500', 'bg-night-600', 'bg-gold-500', 'bg-mint-500', 'bg-ember-700', 'bg-night-800'];

@Component({
  selector: 'app-avatar',
  template: `
    @if (src()) {
      <img [src]="src()" [alt]="name()" class="rounded-full object-cover ring-2 ring-white" [class]="sizeClass()" />
    } @else {
      <span
        class="inline-flex items-center justify-center rounded-full font-bold text-white ring-2 ring-white"
        [class]="sizeClass() + ' ' + color()"
        [attr.aria-label]="name()"
        >{{ initials() }}</span
      >
    }
  `,
})
export class Avatar {
  readonly name = input.required<string>();
  readonly src = input<string | null | undefined>(null);
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  protected readonly initials = computed(() =>
    this.name()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );
  protected readonly color = computed(() => {
    let hash = 0;
    for (const ch of this.name()) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  });
  protected readonly sizeClass = computed(
    () => ({ sm: 'size-7 text-[11px]', md: 'size-10 text-sm', lg: 'size-14 text-lg', xl: 'size-24 text-3xl' })[this.size()],
  );
}

// ─── Event status badge ──────────────────────────────────────────────────────
const STATUS_STYLE: Record<EventStatus, string> = {
  DRAFT: 'bg-cream-200 text-ink-700',
  REGISTRATION_OPEN: 'bg-mint-100 text-mint-600',
  REGISTRATION_CLOSED: 'bg-gold-100 text-gold-500',
  SCHEDULED: 'bg-night-100 text-night-700',
  DRAW_COMPLETED: 'bg-ember-100 text-ember-700',
  EXCHANGE_COMPLETED: 'bg-cream-200 text-ink-500',
  CANCELLED: 'bg-cream-200 text-ink-500 line-through',
};

@Component({
  selector: 'app-status-badge',
  template: `<span class="chip" [class]="style()">{{ label() }}</span>`,
})
export class StatusBadge {
  readonly status = input.required<EventStatus>();
  protected readonly label = computed(() => STATUS_LABEL[this.status()]);
  protected readonly style = computed(() => STATUS_STYLE[this.status()]);
}

// ─── Countdown ───────────────────────────────────────────────────────────────
@Component({
  selector: 'app-countdown',
  template: `
    @if (parts(); as p) {
      <div class="flex gap-2 sm:gap-3" role="timer" [attr.aria-label]="ariaLabel()">
        @for (unit of p; track unit.label) {
          <div class="min-w-14 rounded-2xl bg-white/10 px-2 py-2 text-center backdrop-blur sm:min-w-16">
            <div class="font-display text-2xl font-bold tabular-nums sm:text-3xl">{{ unit.value }}</div>
            <div class="text-[10px] font-semibold tracking-widest text-white/60 uppercase">{{ unit.label }}</div>
          </div>
        }
      </div>
    } @else {
      <span class="font-semibold">Any moment now…</span>
    }
  `,
})
export class Countdown implements OnDestroy {
  readonly target = input.required<string>();
  private readonly now = signal(Date.now());
  private readonly timer = setInterval(() => this.now.set(Date.now()), 1000);

  protected readonly parts = computed(() => {
    const ms = new Date(this.target()).getTime() - this.now();
    if (ms <= 0) return null;
    const s = Math.floor(ms / 1000);
    return [
      { label: 'days', value: Math.floor(s / 86400) },
      { label: 'hrs', value: Math.floor((s % 86400) / 3600) },
      { label: 'min', value: Math.floor((s % 3600) / 60) },
      { label: 'sec', value: s % 60 },
    ];
  });
  protected readonly ariaLabel = computed(() => {
    const p = this.parts();
    return p ? `${p[0]!.value} days ${p[1]!.value} hours ${p[2]!.value} minutes remaining` : 'now';
  });

  ngOnDestroy() {
    clearInterval(this.timer);
  }
}

// ─── Loading / empty / error states ──────────────────────────────────────────
@Component({
  selector: 'app-loading',
  template: `
    <div class="flex flex-col items-center justify-center gap-3 py-16 text-ink-500" role="status">
      <div class="relative size-12">
        <div class="absolute inset-0 animate-ping rounded-xl bg-ember-400/30"></div>
        <div class="relative grid size-12 place-items-center rounded-xl bg-night-900 text-xl">🎁</div>
      </div>
      <span class="text-sm font-medium">{{ label() }}</span>
    </div>
  `,
})
export class Loading {
  readonly label = input('Unwrapping…');
}

@Component({
  selector: 'app-empty-state',
  template: `
    <div class="flex flex-col items-center rounded-(--radius-card) border-2 border-dashed border-ink-900/10 px-6 py-12 text-center">
      <div class="mb-3 text-4xl animate-float" aria-hidden="true">{{ icon() }}</div>
      <h3 class="text-lg font-bold">{{ title() }}</h3>
      <p class="mt-1 max-w-sm text-sm text-ink-500">{{ message() }}</p>
      <div class="mt-5"><ng-content /></div>
    </div>
  `,
})
export class EmptyState {
  readonly icon = input('🎁');
  readonly title = input.required<string>();
  readonly message = input('');
}

@Component({
  selector: 'app-error-state',
  template: `
    <div class="card-pad flex flex-col items-center py-12 text-center" role="alert">
      <div class="mb-2 text-4xl">🙈</div>
      <h3 class="text-lg font-bold">{{ title() }}</h3>
      <p class="mt-1 max-w-sm text-sm text-ink-500">{{ message() }}</p>
      <ng-content />
    </div>
  `,
})
export class ErrorState {
  readonly title = input('We couldn’t load this');
  readonly message = input('It may not exist, or you may not have access to it.');
}

// ─── Toasts + confirm dialog host (rendered once, in the shell) ──────────────
@Component({
  selector: 'app-ui-host',
  template: `
    <div class="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6" aria-live="polite">
      @for (t of ui.toasts(); track t.id) {
        <div
          class="pointer-events-auto flex max-w-md animate-fade-up items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-(--shadow-lift)"
          [class.bg-night-900]="t.kind !== 'error'"
          [class.bg-ember-700]="t.kind === 'error'"
        >
          <span aria-hidden="true">{{ t.kind === 'error' ? '⚠️' : t.kind === 'success' ? '✨' : '💡' }}</span>
          <span class="flex-1">{{ t.message }}</span>
          <button class="text-white/60 hover:text-white" (click)="ui.dismiss(t.id)" aria-label="Dismiss">✕</button>
        </div>
      }
    </div>

    @if (ui.confirmation(); as c) {
      <div class="fixed inset-0 z-[70] flex items-end justify-center bg-night-950/60 p-4 backdrop-blur-sm sm:items-center" (click)="ui.resolveConfirm(false)">
        <div
          class="w-full max-w-md animate-pop-in rounded-3xl bg-white p-6 shadow-(--shadow-lift)"
          role="alertdialog"
          aria-modal="true"
          [attr.aria-label]="c.title"
          (click)="$event.stopPropagation()"
        >
          <h2 class="text-xl font-bold">{{ c.title }}</h2>
          <p class="mt-2 text-sm text-ink-500">{{ c.message }}</p>
          <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button class="btn-secondary" (click)="ui.resolveConfirm(false)">{{ c.cancelLabel ?? 'Cancel' }}</button>
            <button [class]="c.danger ? 'btn bg-ember-600 text-white hover:bg-ember-700' : 'btn-primary'" (click)="ui.resolveConfirm(true)" autofocus>
              {{ c.confirmLabel ?? 'Confirm' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  host: { '(document:keydown.escape)': 'ui.confirmation() && ui.resolveConfirm(false)' },
})
export class UiHost {
  protected readonly ui = inject(UiService);
}

// ─── Copy-to-clipboard button ────────────────────────────────────────────────
@Component({
  selector: 'app-copy-button',
  template: `<button type="button" class="btn-secondary btn-sm" (click)="copy()">{{ copied() ? '✓ Copied' : label() }}</button>`,
})
export class CopyButton {
  readonly value = input.required<string>();
  readonly label = input('Copy');
  protected readonly copied = signal(false);
  private readonly ui = inject(UiService);

  async copy() {
    try {
      await navigator.clipboard.writeText(this.value());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.ui.error('Could not copy - please select and copy manually.');
    }
  }
}

// ─── Decorative sparkles ─────────────────────────────────────────────────────
@Component({
  selector: 'app-sparkles',
  template: `
    @for (s of stars(); track $index) {
      <span
        class="pointer-events-none absolute animate-twinkle text-gold-300"
        [style.left.%]="s.x"
        [style.top.%]="s.y"
        [style.font-size.px]="s.size"
        [style.animation-delay.s]="s.delay"
        aria-hidden="true"
        >✦</span
      >
    }
  `,
  host: { class: 'pointer-events-none absolute inset-0' },
})
export class Sparkles {
  readonly count = input(14);
  protected readonly stars = computed(() =>
    Array.from({ length: this.count() }, (_, i) => ({
      x: (i * 37 + 11) % 100,
      y: (i * 53 + 7) % 100,
      size: 8 + ((i * 7) % 12),
      delay: (i % 6) * 0.45,
    })),
  );
}
