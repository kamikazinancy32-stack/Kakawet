import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth.store';
import { Logo, Sparkles } from '../../shared/ui';

@Component({
  selector: 'app-landing',
  imports: [RouterLink, Logo, Sparkles],
  template: `
    <div class="min-h-dvh bg-night-950 text-white">
      <!-- Hero -->
      <section class="relative overflow-hidden">
        <div
          class="absolute inset-0"
          style="background: radial-gradient(ellipse at 20% 10%, rgb(239 99 85 / .35), transparent 50%), radial-gradient(ellipse at 90% 60%, rgb(243 192 74 / .22), transparent 45%), radial-gradient(ellipse at 50% 110%, rgb(74 58 133 / .7), transparent 60%);"
        ></div>
        <app-sparkles [count]="22" />

        <header class="relative mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
          <app-logo [light]="true" />
          <nav class="flex items-center gap-2">
            @if (auth.isLoggedIn()) {
              <a routerLink="/dashboard" class="btn-gold">Open Kakawet</a>
            } @else {
              <a routerLink="/login" class="btn text-white/80 hover:text-white">Sign in</a>
              <a routerLink="/register" class="btn-primary">Get started</a>
            }
          </nav>
        </header>

        <div class="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-24 sm:px-6 md:grid-cols-[1.1fr_0.9fr] md:pt-16 md:pb-32">
          <div class="animate-fade-up">
            <p class="eyebrow !text-gold-300">Secret Santa · White Elephant · Any celebration</p>
            <h1 class="mt-4 text-5xl leading-[1.02] font-extrabold sm:text-6xl md:text-7xl">
              Who's gifting<br />
              <span class="bg-gradient-to-r from-ember-400 via-gold-300 to-ember-400 bg-clip-text text-transparent italic">whom?</span>
              <span class="block text-white/90">Only they know.</span>
            </h1>
            <p class="mt-6 max-w-lg text-lg text-white/70">
              Kakawet runs your family, friends or team gift exchange from invitation to unwrapping: private groups,
              wishlists, and a fair draw that happens by itself, right on time.
            </p>
            <div class="mt-8 flex flex-wrap gap-3">
              <a routerLink="/register" class="btn-primary px-7 py-3 text-base">Start a gift exchange</a>
              <a routerLink="/join" class="btn bg-white/10 px-7 py-3 text-base text-white ring-1 ring-white/20 hover:bg-white/15">I have an invite code</a>
            </div>
            <p class="mt-6 text-sm text-white/50">Free · Works on any phone · No organiser peeking, ever</p>
          </div>

          <!-- Illustrated gift -->
          <div class="relative mx-auto w-full max-w-sm" aria-hidden="true">
            <div class="absolute inset-8 rounded-full bg-ember-500/30 blur-3xl"></div>
            <div class="relative animate-float">
              <svg viewBox="0 0 200 200" class="w-full drop-shadow-2xl">
                <rect x="30" y="85" width="140" height="95" rx="12" fill="#ef6355" />
                <rect x="30" y="85" width="140" height="95" rx="12" fill="url(#shade)" />
                <rect x="22" y="62" width="156" height="32" rx="8" fill="#f5897d" />
                <rect x="88" y="62" width="24" height="118" fill="#f3c04a" />
                <path d="M100 62c-14-34-52-34-44-8 4 12 26 12 44 8zm0 0c14-34 52-34 44-8-4 12-26 12-44 8z" fill="#f3c04a" />
                <circle cx="100" cy="62" r="9" fill="#e3a417" />
                <text x="100" y="146" text-anchor="middle" font-size="44" font-family="Fraunces, serif" font-weight="800" fill="#1a1233" opacity=".85">?</text>
                <defs>
                  <linearGradient id="shade" x1="0" x2="1">
                    <stop offset="0" stop-color="#000" stop-opacity="0" />
                    <stop offset="1" stop-color="#000" stop-opacity=".18" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <div class="absolute -top-2 -left-4 rotate-[-8deg] rounded-2xl bg-white px-4 py-2 text-sm font-semibold text-ink-900 shadow-(--shadow-lift)">
              🎁 You've been picked!
            </div>
            <div class="absolute -right-2 bottom-6 rotate-[6deg] rounded-2xl bg-gold-400 px-4 py-2 text-sm font-bold text-night-950 shadow-(--shadow-lift)">
              Draw in 2d 4h
            </div>
          </div>
        </div>
      </section>

      <!-- How it works -->
      <section class="bg-cream-50 py-20 text-ink-900">
        <div class="mx-auto max-w-6xl px-4 sm:px-6">
          <p class="eyebrow text-center">How it works</p>
          <h2 class="mt-3 text-center text-3xl font-extrabold sm:text-4xl">From “let's do gifts!” to unwrapping</h2>
          <ol class="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            @for (step of steps; track step.title; let i = $index) {
              <li class="card-pad animate-fade-up" [style.animation-delay.ms]="i * 80">
                <div class="flex items-center gap-3">
                  <span class="grid size-11 place-items-center rounded-2xl bg-night-900 text-xl">{{ step.icon }}</span>
                  <span class="font-display text-sm font-bold text-ink-300">0{{ i + 1 }}</span>
                </div>
                <h3 class="mt-4 text-lg font-bold">{{ step.title }}</h3>
                <p class="mt-1 text-sm text-ink-500">{{ step.text }}</p>
              </li>
            }
          </ol>
        </div>
      </section>

      <!-- Trust -->
      <section class="bg-cream-100 py-20 text-ink-900">
        <div class="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 md:grid-cols-2 md:items-center">
          <div>
            <p class="eyebrow">Built for trust</p>
            <h2 class="mt-3 text-3xl font-extrabold sm:text-4xl">The secret stays a secret. Even from the organiser.</h2>
            <p class="mt-4 text-ink-500">
              The draw is performed by our server with cryptographically secure randomness and saved once, for good.
              Nobody can re-roll it, and there is no “see all pairs” button, not even for the person who created the group.
            </p>
          </div>
          <ul class="grid gap-3">
            @for (point of trust; track point) {
              <li class="card flex items-start gap-3 p-4">
                <span class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-mint-100 text-xs text-mint-600">✓</span>
                <span class="text-sm font-medium">{{ point }}</span>
              </li>
            }
          </ul>
        </div>
      </section>

      <footer class="relative overflow-hidden py-16 text-center">
        <app-sparkles [count]="10" />
        <h2 class="relative text-3xl font-extrabold">Ready for this year's exchange?</h2>
        <a routerLink="/register" class="btn-primary relative mt-6 px-7 py-3 text-base">Create your group</a>
        <p class="relative mt-10 text-xs text-white/40">© {{ year }} Kakawet</p>
      </footer>
    </div>
  `,
})
export class Landing {
  protected readonly auth = inject(AuthStore);
  protected readonly year = new Date().getFullYear();

  protected readonly steps = [
    { icon: '🏡', title: 'Create a private group', text: 'Your family, friends or office, each group completely separate from the rest.' },
    { icon: '💌', title: 'Invite with a link', text: 'Share a link or a short code. Add kids without email as managed profiles.' },
    { icon: '📝', title: 'Make wishlists', text: 'Everyone lists what they love, with prices and links, within your budget.' },
    { icon: '🎡', title: 'The draw happens', text: 'At the exact time you choose, automatically. Then reveal your match in style.' },
  ];

  protected readonly trust = [
    'Each person can only ever see their own match',
    'Organisers can’t view assignments: no admin backdoor',
    'You can see that you’ve been picked, never by whom',
    'Draws run once, on time, even if nobody is online',
    'Kids’ profiles stay private from the parent who set them up',
  ];
}
