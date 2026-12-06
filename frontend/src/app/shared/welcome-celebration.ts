/**
 * The welcome celebration: fireworks + confetti on a canvas, and a popup that
 * stays for exactly 8 seconds (or until closed).
 *
 * Design choices:
 * - Mounted ONCE in the app root, so route changes don't restart or cut it.
 * - It never blocks the app: the overlay ignores the mouse (pointer-events:
 *   none) except for the popup card itself, it doesn't steal keyboard focus,
 *   and Escape closes it.
 * - prefers-reduced-motion: no particles, no bouncy entrance - just the message.
 * - Every timer, animation frame and listener is cleaned up when it closes
 *   or when the component is destroyed.
 */
import { Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { CelebrationService } from '../core/celebration.service';

/** How long the popup stays on screen. */
export const CELEBRATION_MS = 8000;
const EXIT_MS = 280;

@Component({
  selector: 'app-welcome-celebration',
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    @if (celebration(); as c) {
      <div class="pointer-events-none fixed inset-0 z-[70]">
        @if (!reducedMotion) {
          <canvas #canvas class="absolute inset-0 size-full" aria-hidden="true"></canvas>
        }
        <div class="absolute inset-0 grid place-items-center p-4">
          <section
            role="status"
            aria-live="polite"
            aria-labelledby="welcome-title"
            aria-describedby="welcome-text"
            class="pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-3xl bg-night-900 px-6 pt-8 pb-7 text-center text-white shadow-lift ring-1 ring-gold-400/40 sm:px-8"
            [class]="leaving() ? 'animate-celebrate-out' : 'animate-celebrate-in'"
          >
            <div class="pointer-events-none absolute -top-16 left-1/2 size-48 -translate-x-1/2 rounded-full bg-ember-500/25 blur-3xl" aria-hidden="true"></div>

            <button
              type="button"
              class="absolute top-3 right-3 grid size-9 place-items-center rounded-full text-night-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-gold-400"
              aria-label="Close welcome message"
              (click)="close()"
            >
              <svg viewBox="0 0 20 20" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>

            <svg viewBox="0 0 64 64" class="relative mx-auto size-20 motion-safe:animate-float" aria-hidden="true">
              <rect x="12" y="28" width="40" height="28" rx="5" fill="#ef6355" />
              <rect x="8" y="19" width="48" height="12" rx="4" fill="#f5897d" />
              <rect x="29" y="19" width="6" height="37" fill="#f3c04a" />
              <path d="M32 19c-4-10-16-10-14-2 1 4 8 4 14 2zm0 0c4-10 16-10 14-2-1 4-8 4-14 2z" fill="#f3c04a" />
            </svg>

            <p class="relative mt-4 text-xs font-bold tracking-widest text-gold-300 uppercase">{{ greeting() }}</p>
            <h2 id="welcome-title" class="relative mt-2 font-display text-2xl leading-tight font-extrabold sm:text-3xl">
              Ready to gift or be gifted? 🎁
            </h2>
            <p id="welcome-text" class="relative mt-2 text-night-100">Your next little surprise starts here!</p>

            <div class="absolute inset-x-0 bottom-0 h-1 bg-white/10 motion-reduce:hidden" aria-hidden="true">
              @if (!leaving()) {
                <div class="h-full origin-left bg-gradient-to-r from-ember-500 to-gold-400 animate-celebrate-countdown"></div>
              }
            </div>
          </section>
        </div>
      </div>
    }
  `,
})
export class WelcomeCelebration {
  private readonly service = inject(CelebrationService);
  protected readonly celebration = this.service.current;
  protected readonly leaving = signal(false);
  protected readonly reducedMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private exitTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly greeting = computed(() => {
    const c = this.celebration();
    if (!c) return '';
    const first = c.name.trim().split(/\s+/)[0] || 'friend';
    return c.kind === 'signup' ? `Welcome to Kakawet, ${first}!` : `Welcome back, ${first}!`;
  });

  constructor() {
    // Auto-dismiss: a fresh 8-second timer for every new celebration.
    effect((onCleanup) => {
      const id = this.celebration()?.id;
      if (id === undefined) return;
      untracked(() => {
        clearTimeout(this.exitTimer);
        this.leaving.set(false);
      });
      const timer = setTimeout(() => this.close(), CELEBRATION_MS);
      onCleanup(() => clearTimeout(timer));
    });

    // Particles: (re)start whenever a new celebration renders its canvas.
    effect((onCleanup) => {
      const id = this.celebration()?.id;
      const canvas = this.canvas()?.nativeElement;
      if (id === undefined || !canvas) return;
      onCleanup(runFireworks(canvas));
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.exitTimer));
  }

  close() {
    if (!this.celebration() || this.leaving()) return;
    if (this.reducedMotion) {
      this.service.dismiss();
      return;
    }
    this.leaving.set(true);
    this.exitTimer = setTimeout(() => {
      this.service.dismiss();
      this.leaving.set(false);
    }, EXIT_MS);
  }
}

// ─── Canvas fireworks + confetti ─────────────────────────────────────────────
// Plain canvas drawing (no library): a few firework bursts, then a short
// confetti shower in the Kakawet palette. Stops itself once every particle has
// faded, and returns a cleanup function that stops it immediately.

const COLORS = ['#ef6355', '#f5897d', '#f3c04a', '#f8d784', '#1fa88b', '#b4a8dc', '#ffffff'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  color: string;
  kind: 'spark' | 'paper';
  rot: number;
  spin: number;
}

function runFireworks(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = 0;
  let h = 0;
  const resize = () => {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const density = w < 640 ? 0.55 : 1; // fewer particles on phones
  const particles: Particle[] = [];
  const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)]!;

  const burst = () => {
    const x = w * (0.15 + Math.random() * 0.7);
    const y = h * (0.12 + Math.random() * 0.3);
    const hue = pick();
    const n = Math.round(56 * density);
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const speed = 1.6 + Math.random() * 4.2;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        maxAge: 55 + Math.random() * 35,
        size: 1.6 + Math.random() * 1.6,
        color: Math.random() < 0.7 ? hue : pick(),
        kind: 'spark', rot: 0, spin: 0,
      });
    }
  };

  const shower = () => {
    const n = Math.round(110 * density);
    for (let i = 0; i < n; i++) {
      particles.push({
        x: Math.random() * w,
        y: -20 - Math.random() * h * 0.4,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 1.5 + Math.random() * 2.5,
        age: 0,
        maxAge: 260 + Math.random() * 80,
        size: 6 + Math.random() * 5,
        color: pick(),
        kind: 'paper',
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.25,
      });
    }
  };

  // [delay ms, effect] - the animation keeps running while any are pending.
  const plan: [number, () => void][] = [[0, burst], [180, shower], [450, burst], [950, burst], [1550, burst], [2200, burst]];
  let pending = plan.length;
  const schedule = plan.map(([delay, fn]) => setTimeout(() => { pending--; fn(); }, delay));

  let frame = 0;
  let last = performance.now();
  const tick = (now: number) => {
    const f = Math.min((now - last) / 16.67, 3); // frame-rate independent
    last = now;
    ctx.clearRect(0, 0, w, h);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]!;
      p.age += f;
      if (p.kind === 'spark') {
        p.vx *= Math.pow(0.97, f);
        p.vy = p.vy * Math.pow(0.97, f) + 0.07 * f;
      } else {
        p.vy = Math.min(p.vy + 0.04 * f, 3.6);
        p.vx += Math.sin((p.age + i) / 18) * 0.04 * f; // gentle flutter
        p.rot += p.spin * f;
      }
      p.x += p.vx * f;
      p.y += p.vy * f;

      const fade = p.kind === 'spark' ? 1 - p.age / p.maxAge : Math.min(1, (p.maxAge - p.age) / 50);
      if (fade <= 0 || p.y > h + 30) {
        particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = fade;
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.age / 9 + i)); // paper turning over
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    frame = particles.length || pending ? requestAnimationFrame(tick) : 0;
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    schedule.forEach(clearTimeout);
    window.removeEventListener('resize', resize);
    ctx.clearRect(0, 0, w, h);
  };
}
