import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { FieldError } from '../../shared/form-utils';
import { AuthLayout } from './auth-layout';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, FieldError],
  template: `
    <app-auth-layout>
      <h1 class="text-3xl font-extrabold">Welcome back</h1>
      <p class="mt-2 text-sm text-ink-500">Sign in with your email, or the username your group admin gave you.</p>

      @if (expired()) {
        <p class="mt-4 rounded-xl bg-gold-100 px-4 py-3 text-sm text-ink-700">Your session expired. Please sign in again.</p>
      }
      @if (error()) {
        <p class="mt-4 rounded-xl bg-ember-50 px-4 py-3 text-sm font-medium text-ember-700" role="alert">{{ error() }}</p>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-6 space-y-4" novalidate>
        <div>
          <label class="label" for="identifier">Email or username</label>
          <input id="identifier" class="input" formControlName="identifier" autocomplete="username" autofocus />
          <app-field-error [control]="form.controls.identifier" label="Email or username" />
        </div>
        <div>
          <label class="label" for="password">Password or access code</label>
          <input id="password" type="password" class="input" formControlName="password" autocomplete="current-password" />
          <app-field-error [control]="form.controls.password" label="Password" />
        </div>
        <button class="btn-primary w-full py-3" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
      </form>

      <p class="mt-6 text-center text-sm text-ink-500">
        New to Kakawet? <a class="link" routerLink="/register" [queryParams]="returnUrl() ? { returnUrl: returnUrl() } : {}">Create an account</a>
      </p>
    </app-auth-layout>
  `,
})
export class Login {
  readonly returnUrl = input<string>();
  readonly expired = input<string>();
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly form = inject(NonNullableFormBuilder).group({
    identifier: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  async submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { identifier, password } = this.form.getRawValue();
      const user = await this.auth.login(identifier.trim(), password);
      // Managed profiles must choose their own password first.
      await this.router.navigateByUrl(user.mustSetPassword ? '/set-password' : safeReturnUrl(this.returnUrl()));
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}

/** Only allow in-app paths (prevents "open redirect" tricks like ?returnUrl=https://evil.com). */
export function safeReturnUrl(url: string | undefined): string {
  return url && url.startsWith('/') && !url.startsWith('//') ? url : '/dashboard';
}
