/**
 * The signed-in user, stored in a SIGNAL so any component can read it and
 * automatically re-render when it changes (login, logout, profile edit).
 *
 * Note: this is UX state only. The real security check happens on the server
 * for every request - hiding a button here never grants or removes access.
 */
import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api } from './api';
import type { User } from './models';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  private readonly _user = signal<User | null>(null);
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user() !== null);
  readonly needsPasswordSetup = computed(() => this._user()?.mustSetPassword === true);
  readonly isPlatformAdmin = computed(() => this._user()?.platformRole === 'PLATFORM_ADMIN');

  /** Called once at startup: "is there already a session cookie?" */
  async restoreSession(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.get<{ user: User }>('/api/auth/me'));
      this._user.set(res.user);
    } catch {
      this._user.set(null);
    }
  }

  async login(identifier: string, password: string) {
    const res = await this.api.post<{ user: User }>('/auth/login', { identifier, password });
    this._user.set(res.user);
    return res.user;
  }

  async register(input: { email: string; password: string; displayName: string }) {
    const res = await this.api.post<{ user: User }>('/auth/register', input);
    this._user.set(res.user);
    return res.user;
  }

  async setInitialPassword(newPassword: string) {
    const res = await this.api.post<{ user: User }>('/auth/set-password', { newPassword });
    this._user.set(res.user);
  }

  async updateProfile(data: Partial<Pick<User, 'displayName' | 'avatarUrl' | 'emailNotifications'>>) {
    const res = await this.api.patch<{ user: User }>('/users/me', data);
    this._user.set(res.user);
  }

  async logout() {
    try {
      await this.api.post('/auth/logout');
    } finally {
      this.clear();
      await this.router.navigateByUrl('/');
    }
  }

  /** Used when the server says our session is no longer valid. */
  clear() {
    this._user.set(null);
  }
}
