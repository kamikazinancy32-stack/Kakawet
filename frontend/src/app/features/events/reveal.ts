/**
 * THE REVEAL ✨
 *
 * Important: the recipient was already chosen - securely and once - by the
 * server at draw time. This page only plays an animation that lands on the
 * saved result from GET /my-assignment. Refreshing or replaying can never
 * change who you are gifting.
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, OnDestroy, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { formatBudget, formatInZone } from '../../core/format';
import type { MyAssignment, Participant } from '../../core/models';
import { Avatar, Countdown, ErrorState, Loading, Sparkles } from '../../shared/ui';

type Phase = 'idle' | 'shaking' | 'spinning' | 'done';

@Component({
  selector: 'app-reveal',
  imports: [RouterLink, Avatar, Countdown, ErrorState, Loading, Sparkles],
  styles: `
    @keyframes shake {
      0%, 100% { transform: rotate(0) scale(1); }
      15% { transform: rotate(-8deg) scale(1.03); }
      30% { transform: rotate(7deg) scale(1.05); }
      45% { transform: rotate(-6deg) scale(1.06); }
      60% { transform: rotate(5deg) scale(1.08); }
      75% { transform: rotate(-3deg) scale(1.1); }
    }
    .shake { animation: shake 0.4s ease-in-out 3; }
    @keyframes confetti-fall {
      0% { transform: translate3d(0, -10vh, 0) rotate(0); opacity: 1; }
      100% { transform: translate3d(var(--drift), 105vh, 0) rotate(var(--spin)); opacity: 0.9; }
    }
    .confetti {
      position: absolute;
      top: 0;
      width: 9px;
      height: 14px;
      border-radius: 2px;
      animation: confetti-fall var(--dur) cubic-bezier(0.25, 0.6, 0.4, 1) var(--delay) forwards;
      opacity: 0;
    }
    @keyframes glow {
      0%, 100% { box-shadow: 0 0 0 0 rgb(243 192 74 / 0.45); }
      50% { box-shadow: 0 0 0 22px rgb(243 192 74 / 0); }
    }
    .glow { animation: glow 2.2s ease-in-out infinite; }
  `,
  template: `
    <section class="relative min-h-[calc(100dvh-4rem)] overflow-hidden bg-night-950 text-white">
      <div
        class="absolute inset-0"
        style="background-image: radial-gradient(circle at 20% 15%, rgb(239 99 85 / .28), transparent 45%), radial-gradient(circle at 80% 85%, rgb(243 192 74 / .2), transparent 45%)"
        aria-hidden="true"
      ></div>
      <app-sparkles [count]="22" />

      @if (showConfetti()) {
        <div class="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">
          @for (c of confetti; track $index) {
            <span
              class="confetti"
              [style.left.%]="c.x"
              [style.background]="c.color"
              [style.--drift]="c.drift + 'px'"
              [style.--spin]="c.spin + 'deg'"
              [style.--dur]="c.dur + 's'"
              [style.--delay]="c.delay + 's'"
            ></span>
          }
        </div>
      }

      <div class="relative z-10 mx-auto flex min-h-[calc(100dvh-4rem)] max-w-xl flex-col items-center justify-center px-5 py-12 text-center">
        <a [routerLink]="['/events', eventId()]" class="absolute top-5 left-5 text-sm font-semibold text-white/60 hover:text-white">← Event</a>

        @if (assignment.isLoading() && !assignment.hasValue()) {
          <app-loading label="Fetching your secret…" />
        } @else if (assignment.error() || !assignment.hasValue()) {
          <app-error-state title="No reveal here" message="Only participants of this event have a secret to reveal." />
        } @else {
          @let a = assignment.value()!;

          @if (a.gameMode !== 'SECRET_SANTA') {
            <h1 class="text-3xl font-extrabold">This is a White Elephant exchange</h1>
            <p class="mt-2 text-white/70">There are no secret recipients - check the turn order on the event page.</p>
            <a [routerLink]="['/events', eventId()]" class="btn-gold mt-6">See turn order</a>
          } @else if (!a.assigned) {
            <!-- Before the draw -->
            <div class="text-7xl animate-float" aria-hidden="true">🎁</div>
            <p class="eyebrow mt-6 !text-gold-300">Patience, elf</p>
            <h1 class="mt-2 text-3xl font-extrabold sm:text-4xl">The draw hasn't happened yet</h1>
            <p class="mt-3 text-white/70">It happens automatically on {{ fmt(a.drawAt, a.timezone) }}. Come back then!</p>
            <div class="mt-8"><app-countdown [target]="a.drawAt" /></div>
          } @else if (showResult()) {
            <!-- The private result -->
            <div class="w-full animate-pop-in rounded-[2rem] bg-white p-6 text-ink-900 shadow-(--shadow-lift) sm:p-8">
              <p class="eyebrow">{{ a.eventName }}</p>
              <p class="mt-3 text-sm font-semibold text-ink-500">You're gifting…</p>
              <div class="mt-4 flex justify-center transition" [class.blur-xl]="hidden()">
                <app-avatar [name]="a.recipient!.displayName" [src]="a.recipient!.avatarUrl" size="xl" />
              </div>
              <h1 class="mt-4 text-4xl font-extrabold transition sm:text-5xl" [class.blur-lg]="hidden()" [attr.aria-hidden]="hidden()">
                {{ a.recipient!.displayName }}
              </h1>
              <button class="btn-ghost btn-sm mt-2" (click)="hidden.set(!hidden())">{{ hidden() ? '👀 Show name' : '🙈 Hide name' }}</button>

              <dl class="mt-5 grid grid-cols-2 gap-3 text-left">
                <div class="rounded-2xl bg-cream-100 p-3">
                  <dt class="text-xs font-bold tracking-wider text-ink-500 uppercase">Budget</dt>
                  <dd class="mt-0.5 font-bold">{{ budget() }}</dd>
                </div>
                <div class="rounded-2xl bg-cream-100 p-3">
                  <dt class="text-xs font-bold tracking-wider text-ink-500 uppercase">Exchange</dt>
                  <dd class="mt-0.5 text-sm font-bold">{{ fmt(a.exchangeAt, a.timezone, false) }}</dd>
                </div>
              </dl>

              <div class="mt-6 flex flex-col gap-2">
                <a [routerLink]="['/events', eventId(), 'recipient']" class="btn-primary">🎁 See their wishlist</a>
                <a routerLink="/gifts" class="btn-secondary">Track my gift preparation</a>
              </div>
              <p class="mt-5 text-xs text-ink-500">🤫 Keep it secret! Nobody else - not even the organisers - can see this.</p>
            </div>
            <button class="btn-ghost mt-6 text-white/70 hover:bg-white/10 hover:text-white" (click)="replay()">↻ Replay the reveal</button>
          } @else {
            <!-- The stage -->
            @if (phase() === 'spinning') {
              <p class="eyebrow !text-gold-300">Drawing your name…</p>
              <div class="glow mt-6 w-full max-w-sm rounded-[2rem] bg-white/10 p-6 ring-1 ring-white/20 backdrop-blur" aria-live="off">
                <div class="flex items-center justify-center gap-4">
                  <app-avatar [name]="spinName()" size="lg" />
                  <span class="font-display text-3xl font-extrabold">{{ spinName() }}</span>
                </div>
              </div>
              <p class="mt-6 text-sm text-white/60">✨ ✨ ✨</p>
            } @else {
              <p class="eyebrow !text-gold-300">{{ a.eventName }}</p>
              <h1 class="mt-2 text-3xl font-extrabold sm:text-4xl">Your secret is wrapped and waiting</h1>
              <p class="mt-2 text-white/70">Make sure nobody is looking over your shoulder 👀</p>
              <button
                class="group mt-10 rounded-3xl p-4 focus-visible:outline-gold-400"
                [class.shake]="phase() === 'shaking'"
                [disabled]="phase() !== 'idle'"
                (click)="start()"
                aria-label="Open your gift to reveal who you are gifting"
              >
                <svg viewBox="0 0 200 200" class="size-52 drop-shadow-[0_20px_40px_rgba(239,99,85,0.45)] transition group-hover:scale-105 sm:size-64" aria-hidden="true">
                  <rect x="30" y="90" width="140" height="95" rx="12" fill="#ef6355" />
                  <rect x="22" y="62" width="156" height="36" rx="10" fill="#f5897d" />
                  <rect x="90" y="62" width="20" height="123" fill="#f3c04a" />
                  <rect x="30" y="128" width="140" height="14" fill="#f3c04a" opacity=".55" />
                  <path d="M100 62c-14-34-58-36-50-8 4 13 30 12 50 8zm0 0c14-34 58-36 50-8-4 13-30 12-50 8z" fill="#f3c04a" />
                  <circle cx="100" cy="60" r="10" fill="#e3a417" />
                </svg>
              </button>
              <p class="mt-6 font-semibold text-gold-300">{{ phase() === 'shaking' ? 'Ooh, something’s rattling…' : 'Tap the gift to open it' }}</p>
            }
          }
        }
      </div>
    </section>
  `,
})
export class Reveal implements OnDestroy {
  readonly eventId = input.required<string>();
  private readonly api = inject(Api);

  protected readonly assignment = httpResource<MyAssignment>(() => `/api/events/${this.eventId()}/my-assignment`);
  private readonly participants = httpResource<{ participants: Participant[] }>(() => `/api/events/${this.eventId()}/participants`);

  protected readonly phase = signal<Phase>('idle');
  protected readonly replaying = signal(false);
  protected readonly hidden = signal(false);
  protected readonly showConfetti = signal(false);
  protected readonly spinName = signal('');
  private timers: ReturnType<typeof setTimeout>[] = [];

  /** Result shows when the animation finished, or when already revealed earlier (unless replaying). */
  protected readonly showResult = computed(() => {
    const a = this.assignment.value();
    if (!a?.assigned) return false;
    return this.phase() === 'done' || (a.revealed && !this.replaying());
  });

  protected readonly budget = computed(() => {
    const a = this.assignment.value();
    return a ? formatBudget(a.budgetMinCents, a.budgetMaxCents, a.currency) : '';
  });

  /** Decorative confetti pieces, generated once. */
  protected readonly confetti = Array.from({ length: 60 }, (_, i) => ({
    x: (i * 41) % 100,
    color: ['#ef6355', '#f3c04a', '#f8d784', '#1fa88b', '#ebe7f7', '#f5897d'][i % 6],
    drift: ((i * 29) % 160) - 80,
    spin: 360 + ((i * 47) % 540),
    dur: 2.4 + ((i * 13) % 20) / 10,
    delay: ((i * 7) % 10) / 20,
  }));

  protected fmt(iso: string, tz: string, withZone = true) {
    return formatInZone(iso, tz, withZone);
  }

  start() {
    const a = this.assignment.value();
    if (!a?.recipient || this.phase() !== 'idle') return;

    // Respect users who prefer less motion: go straight to the result.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.finish();
      return;
    }

    this.phase.set('shaking');
    this.later(() => this.spin(a.recipient!.displayName), 1250);
  }

  /** Cycles through names, slowing down, and ALWAYS lands on the real recipient. */
  private spin(realName: string) {
    this.phase.set('spinning');
    const others = (this.participants.value()?.participants ?? []).filter((p) => !p.isMe).map((p) => p.displayName);
    const pool = others.length ? others : [realName, '???', '…'];
    const steps = 24;
    let elapsed = 0;
    for (let i = 0; i < steps; i++) {
      elapsed += 55 + Math.pow(i / steps, 3) * 420; // ease-out: fast at first, then slow
      const name = i === steps - 1 ? realName : pool[i % pool.length]!;
      this.later(() => this.spinName.set(name), elapsed);
    }
    this.later(() => this.finish(), elapsed + 650);
  }

  private finish() {
    this.phase.set('done');
    this.showConfetti.set(true);
    this.later(() => this.showConfetti.set(false), 5000);
    // Remember that this person has seen their reveal (so next time we show the result directly).
    if (!this.assignment.value()?.revealed) {
      this.api.post<MyAssignment>(`/events/${this.eventId()}/my-assignment/reveal`).then(
        (updated) => this.assignment.set(updated),
        () => {
          /* non-critical: the result is still shown */
        },
      );
    }
  }

  replay() {
    this.clearTimers();
    this.replaying.set(true);
    this.hidden.set(false);
    this.phase.set('idle');
  }

  private later(fn: () => void, ms: number) {
    this.timers.push(setTimeout(fn, ms));
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  ngOnDestroy() {
    this.clearTimers();
  }
}
