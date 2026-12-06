/**
 * Split-screen layout shared by the sign-in, sign-up and password pages.
 */
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo, Sparkles } from '../../shared/ui';

@Component({
  selector: 'app-auth-layout',
  imports: [RouterLink, Logo, Sparkles],
  template: `
    <div class="grid min-h-dvh md:grid-cols-2">
      <aside class="night-panel !rounded-none hidden flex-col justify-between p-10 md:flex">
        <app-sparkles [count]="16" />
        <a routerLink="/" class="relative"><app-logo [light]="true" /></a>
        <div class="relative">
          <p class="font-display text-4xl leading-tight font-extrabold">{{ tagline() }}</p>
          <p class="mt-4 max-w-sm text-white/60">{{ subline() }}</p>
        </div>
        <p class="relative text-xs text-white/40">Private groups · Secure draws · Zero spoilers</p>
      </aside>
      <main class="flex flex-col justify-center px-5 py-10 sm:px-10">
        <a routerLink="/" class="mb-10 md:hidden"><app-logo /></a>
        <div class="mx-auto w-full max-w-sm animate-fade-up">
          <ng-content />
        </div>
      </main>
    </div>
  `,
})
export class AuthLayout {
  readonly tagline = input('Good gifts start with a little mystery.');
  readonly subline = input('Sign in to see your groups, wishlists and secret matches.');
}
