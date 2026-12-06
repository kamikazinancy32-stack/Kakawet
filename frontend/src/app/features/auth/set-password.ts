/**
 * First sign-in of a MANAGED profile (e.g. a child). The one-time access code
 * from the group admin is replaced by a password only this person knows, so
 * the admin can never sign in as them and see their secret assignment.
 */
import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { CelebrationService } from '../../core/celebration.service';
import { FieldError } from '../../shared/form-utils';
import { AuthLayout } from './auth-layout';

@Component({
  selector: 'app-set-password',
  imports: [ReactiveFormsModule, AuthLayout, FieldError],
  template: `
    <app-auth-layout tagline="Your secrets, your password." subline="Choose a password that only you know. Not even the grown-up who set up your profile will see it.">
      <p class="eyebrow">One last step</p>
      <h1 class="mt-2 text-3xl font-extrabold">Hi {{ name() }}! 👋</h1>
      <p class="mt-2 text-sm text-ink-500">
        Choose your own private password. After this, the access code you were given stops working, so your gift match stays
        just between you and Kakawet.
      </p>

      @if (error()) {
        <p class="mt-4 rounded-xl bg-ember-50 px-4 py-3 text-sm font-medium text-ember-700" role="alert">{{ error() }}</p>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" class="mt-6 space-y-4" novalidate>
        <div>
          <label class="label" for="pw">New password</label>
          <input id="pw" type="password" class="input" formControlName="password" autocomplete="new-password" autofocus />
          <app-field-error [control]="form.controls.password" label="Password" />
        </div>
        <div>
          <label class="label" for="pw2">Type it again</label>
          <input id="pw2" type="password" class="input" formControlName="confirm" autocomplete="new-password" />
          @if (mismatch()) {
            <p class="field-error">The passwords don't match.</p>
          }
        </div>
        <button class="btn-primary w-full py-3" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save my password' }}</button>
        <button type="button" class="btn-ghost w-full" (click)="auth.logout()">Sign out</button>
      </form>
    </app-auth-layout>
  `,
})
export class SetPassword {
  protected readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly celebration = inject(CelebrationService);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly mismatch = signal(false);
  protected readonly name = computed(() => this.auth.user()?.displayName ?? 'there');

  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    confirm: ['', [Validators.required]],
  });

  async submit() {
    this.form.markAllAsTouched();
    const { password, confirm } = this.form.getRawValue();
    this.mismatch.set(password !== confirm);
    if (this.form.invalid || this.mismatch()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.setInitialPassword(password);
      await this.router.navigateByUrl('/dashboard');
      // A managed profile's sign-in is only complete now - welcome them in.
      this.celebration.celebrate('signin', this.auth.user()?.displayName ?? '');
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
