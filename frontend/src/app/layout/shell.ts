/**
 * The signed-in layout: top bar on desktop, bottom tab bar on mobile.
 */
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthStore } from '../core/auth.store';
import { NotificationsStore } from '../core/notifications.store';
import { Avatar, Logo } from '../shared/ui';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Logo, Avatar],
  template: `
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 btn-primary">Skip to content</a>

    <header class="sticky top-0 z-40 border-b border-ink-900/5 bg-cream-50/85 backdrop-blur-md">
      <div class="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <a routerLink="/dashboard" aria-label="Kakawet home"><app-logo /></a>

        <nav class="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
          @for (item of nav; track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="!bg-night-900 !text-white"
              class="rounded-full px-4 py-2 text-sm font-semibold text-ink-700 transition hover:bg-ink-900/5"
              >{{ item.label }}</a
            >
          }
        </nav>

        <div class="ml-auto flex items-center gap-2">
          <a
            routerLink="/notifications"
            class="relative grid size-10 place-items-center rounded-full transition hover:bg-ink-900/5"
            [attr.aria-label]="'Notifications, ' + notifications.unread() + ' unread'"
          >
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            @if (notifications.unread() > 0) {
              <span class="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-ember-500 px-1 text-[10px] font-bold text-white">
                {{ notifications.unread() > 9 ? '9+' : notifications.unread() }}
              </span>
            }
          </a>

          <div class="relative">
            <button
              class="flex items-center gap-2 rounded-full p-1 pr-1 transition hover:bg-ink-900/5 sm:pr-3"
              (click)="menuOpen.set(!menuOpen())"
              [attr.aria-expanded]="menuOpen()"
              aria-haspopup="menu"
            >
              <app-avatar [name]="auth.user()?.displayName ?? '?'" [src]="auth.user()?.avatarUrl" size="sm" />
              <span class="hidden text-sm font-semibold sm:inline">{{ auth.user()?.displayName }}</span>
            </button>
            @if (menuOpen()) {
              <div class="fixed inset-0 z-40" (click)="menuOpen.set(false)"></div>
              <div class="absolute right-0 z-50 mt-2 w-56 animate-pop-in overflow-hidden rounded-2xl bg-white py-2 shadow-(--shadow-lift) ring-1 ring-ink-900/5" role="menu">
                <a routerLink="/profile" class="block px-4 py-2 text-sm hover:bg-cream-100" role="menuitem" (click)="menuOpen.set(false)">👤 Profile</a>
                <a routerLink="/settings" class="block px-4 py-2 text-sm hover:bg-cream-100" role="menuitem" (click)="menuOpen.set(false)">⚙️ Settings</a>
                @if (auth.isPlatformAdmin()) {
                  <a routerLink="/admin" class="block px-4 py-2 text-sm hover:bg-cream-100" role="menuitem" (click)="menuOpen.set(false)">🛡️ Platform admin</a>
                }
                <hr class="my-2 border-ink-900/5" />
                <button class="block w-full px-4 py-2 text-left text-sm text-ember-700 hover:bg-ember-50" role="menuitem" (click)="logout()">Sign out</button>
              </div>
            }
          </div>
        </div>
      </div>
    </header>

    <main id="main" class="pb-24 md:pb-8">
      <router-outlet />
    </main>

    <!-- Mobile tab bar -->
    <nav class="fixed inset-x-0 bottom-0 z-40 border-t border-ink-900/5 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Main">
      <div class="grid grid-cols-4">
        @for (item of mobileNav; track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="!text-ember-600"
            class="flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold text-ink-500"
          >
            <span class="text-lg" aria-hidden="true">{{ item.icon }}</span>{{ item.label }}
          </a>
        }
      </div>
    </nav>
  `,
})
export class Shell implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthStore);
  protected readonly notifications = inject(NotificationsStore);
  private readonly router = inject(Router);
  protected readonly menuOpen = signal(false);

  protected readonly nav = [
    { path: '/dashboard', label: 'Home' },
    { path: '/groups', label: 'Groups' },
    { path: '/gifts', label: 'My gifts' },
  ];
  protected readonly mobileNav = [
    { path: '/dashboard', label: 'Home', icon: '🏠' },
    { path: '/groups', label: 'Groups', icon: '👨‍👩‍👧' },
    { path: '/gifts', label: 'Gifts', icon: '🎁' },
    { path: '/profile', label: 'Profile', icon: '👤' },
  ];

  private readonly sub = this.router.events
    .pipe(filter((e) => e instanceof NavigationEnd))
    .subscribe(() => void this.notifications.refresh());

  ngOnInit() {
    this.notifications.start();
  }

  ngOnDestroy() {
    this.notifications.stop();
    this.sub.unsubscribe();
  }

  logout() {
    this.menuOpen.set(false);
    void this.auth.logout();
  }
}
