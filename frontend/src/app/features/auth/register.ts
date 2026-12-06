import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CelebrationService } from '../../core/celebration.service';
import { RememberedIdentity } from '../../core/remembered-identity';
import { FieldError } from '../../shared/form-utils';
import { AuthLayout } from './auth-layout';
import { safeReturnUrl } from './login';

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, FieldError],
  template: `
    <app-auth-layout tagline="Let's get the gifts going." subline="Create a free account to start or join a gift exchange.">
      <h1 class="text-3xl font-extrabold">Create your account</h1>
      <p class="mt-2 text-sm text-ink-500">It takes less than a minute.</p>

      @if (error()) {
        <p class="mt-4 rounded-xl bg-ember-50 px-4 py-3 text-sm font-medium text-ember-700" role="alert">{{ error() }}</p>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-6 space-y-4" novalidate>
        <div>
          <label class="label" for="displayName">Your name</label>
          <input id="displayName" class="input" formControlName="displayName" autocomplete="name" placeholder="e.g. Nancy" />
          <p class="hint">This is what your group sees.</p>
          <app-field-error [control]="form.controls.displayName" label="Name" />
        </div>
        <div>
          <label class="label" for="email">Email</label>
          <input id="email" type="email" class="input" formControlName="email" autocomplete="email" />
          <app-field-error [control]="form.controls.email" label="Email" />
        </div>
        <div>
          <label class="label" for="password">Password</label>
          <input id="password" type="password" class="input" formControlName="password" autocomplete="new-password" />
          <p class="hint">At least 8 characters.</p>
          <app-field-error [control]="form.controls.password" label="Password" />
        </div>
        <button class="btn-primary w-full py-3" [disabled]="busy()">{{ busy() ? 'Creating account…' : 'Create account' }}</button>
      </form>

      <p class="mt-6 text-center text-sm text-ink-500">
        Already have an account? <a class="link" routerLink="/login" [queryParams]="returnUrl() ? { returnUrl: returnUrl() } : {}">Sign in</a>
      </p>
    </app-auth-layout>
  `,
})
export class Register {
  readonly returnUrl = input<string>();
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly celebration = inject(CelebrationService);
  private readonly remembered = inject(RememberedIdentity);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly form = inject(NonNullableFormBuilder).group({
    displayName: ['', [Validators.required, Validators.maxLength(60)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
  });

  async submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const v = this.form.getRawValue();
      const user = await this.auth.register({ ...v, displayName: v.displayName.trim(), email: v.email.trim() });
      // Only reached when the account was created. Prefill sign-in next time.
      this.remembered.remember(user.email ?? v.email);
      await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
      this.celebration.celebrate('signup', user.displayName);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
