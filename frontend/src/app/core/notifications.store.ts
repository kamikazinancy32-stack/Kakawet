/**
 * Keeps the unread-notification badge up to date (signal + light polling).
 */
import { Injectable, inject, signal } from '@angular/core';
import { Api } from './api';
import { AuthStore } from './auth.store';
import type { Notification } from './models';

@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  private readonly api = inject(Api);
  private readonly auth = inject(AuthStore);
  readonly unread = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;

  start() {
    if (this.timer) return;
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), 60_000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async refresh() {
    if (!this.auth.isLoggedIn() || this.auth.needsPasswordSetup()) return;
    try {
      const res = await this.api.get<{ items: Notification[]; unreadCount: number }>('/notifications');
      this.unread.set(res.unreadCount);
    } catch {
      /* the badge is non-critical */
    }
  }
}
