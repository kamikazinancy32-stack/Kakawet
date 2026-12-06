import { Component, ElementRef, afterNextRender, inject, input, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CelebrationService } from '../../core/celebration.service';
import { RememberedIdentity } from '../../core/remembered-identity';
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
          <div class="flex items-baseline justify-between gap-3">
            <label class="label" for="identifier">Email or username</label>
            @if (remembered.value()) {
              <button type="button" class="link mb-1.5 text-xs" (click)="useAnotherAccount()" aria-label="Not you? Forget this email or username and use a different account">
                Not you?
              </button>
            }
          </div>
          <input #identifierInput id="identifier" class="input" formControlName="identifier" autocomplete="username" />
          <app-field-error [control]="form.controls.identifier" label="Email or username" />
        </div>
        <div>
          <label class="label" for="password">Password or access code</label>
          <input #passwordInput id="password" type="password" class="input" formControlName="password" autocomplete="current-password" />
          <app-field-error [control]="form.controls.password" label="Password" />
        </div>
        <div>
          <label class="flex cursor-pointer items-center gap-2.5 text-sm text-ink-700">
            <input type="checkbox" class="size-4 shrink-0 accent-ember-600" formControlName="rememberMe" aria-describedby="remember-hint" />
            Remember my email or username on this device
          </label>
          <p id="remember-hint" class="hint pl-6.5">Only your email or username is saved, never your password. Untick on a shared device.</p>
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
  private readonly celebration = inject(CelebrationService);
  protected readonly remembered = inject(RememberedIdentity);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private readonly identifierInput = viewChild.required<ElementRef<HTMLInputElement>>('identifierInput');
  private readonly passwordInput = viewChild.required<ElementRef<HTMLInputElement>>('passwordInput');

  protected readonly form = inject(NonNullableFormBuilder).group({
    // Prefilled with the last email/username that signed in on this device.
    identifier: [this.remembered.value() ?? '', [Validators.required]],
    password: ['', [Validators.required]],
    rememberMe: [true],
  });

  constructor() {
    // Put the cursor where the user needs to type next.
    afterNextRender(() => (this.form.controls.identifier.value ? this.passwordInput() : this.identifierInput()).nativeElement.focus());
  }

  /** Shared device: forget the remembered account and start fresh. */
  protected useAnotherAccount() {
    this.remembered.forget();
    this.form.controls.identifier.reset('');
    this.form.controls.password.reset('');
    this.identifierInput().nativeElement.focus();
  }

  async submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { identifier, password, rememberMe } = this.form.getRawValue();
      const user = await this.auth.login(identifier.trim(), password);
      // Only reached when the server accepted the credentials.
      if (rememberMe) this.remembered.remember(identifier);
      else this.remembered.forget();
      // Managed profiles must choose their own password first (they're celebrated after that).
      await this.router.navigateByUrl(user.mustSetPassword ? '/set-password' : safeReturnUrl(this.returnUrl()));
      if (!user.mustSetPassword) this.celebration.celebrate('signin', user.displayName);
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
