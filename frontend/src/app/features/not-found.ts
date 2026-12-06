import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../core/auth.store';
import { Logo, Sparkles } from '../shared/ui';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, Logo, Sparkles],
  template: `
    <div class="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-night-950 px-4 text-center text-white">
      <app-sparkles [count]="20" />
      <a routerLink="/" class="relative mb-10" aria-label="Kakawet home"><app-logo [light]="true" /></a>
      <div class="relative animate-float text-7xl" aria-hidden="true">📦</div>
      <h1 class="relative mt-6 text-4xl font-bold sm:text-5xl">This box is empty</h1>
      <p class="relative mt-3 max-w-md text-white/70">The page you’re looking for doesn’t exist - or it’s still being wrapped.</p>
      <a [routerLink]="auth.isLoggedIn() ? '/dashboard' : '/'" class="btn-gold relative mt-8">Take me home</a>
    </div>
  `,
})
export class NotFound {
  protected readonly auth = inject(AuthStore);
}
