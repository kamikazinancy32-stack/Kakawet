/**
 * Account settings: password, email notifications, sessions.
 */
import { Component, inject, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { UiService } from '../../core/ui.service';
import { FieldError } from '../../shared/form-utils';

/** Form-level check: "new password" and "confirm" must match. */
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const v = group.value as { newPassword: string; confirm: string };
  return v.newPassword && v.confirm && v.newPassword !== v.confirm ? { mismatch: true } : null;
}

@Component({
  selector: 'app-settings',
  imports: [ReactiveFormsModule, FieldError],
  template: `
    <div class="page-narrow space-y-6">
      <div>
        <p class="eyebrow">Settings</p>
        <h1 class="mt-1 text-3xl font-bold">Account & security</h1>
      </div>

      <!-- Password -->
      <form class="card-pad space-y-4" [formGroup]="pwForm" (ngSubmit)="changePassword()" aria-labelledby="pw-heading">
        <div>
          <h2 id="pw-heading" class="text-xl font-bold">🔒 Change password</h2>
          <p class="mt-1 text-sm text-ink-500">Changing your password signs you out on every other device.</p>
        </div>
        <div>
          <label class="label" for="current">Current password</label>
          <input id="current" type="password" class="input" formControlName="currentPassword" autocomplete="current-password" />
          <app-field-error [control]="pwForm.controls.currentPassword" label="Current password" />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="label" for="new">New password</label>
            <input id="new" type="password" class="input" formControlName="newPassword" autocomplete="new-password" />
            <app-field-error [control]="pwForm.controls.newPassword" label="New password" />
          </div>
          <div>
            <label class="label" for="confirm">Confirm new password</label>
            <input id="confirm" type="password" class="input" formControlName="confirm" autocomplete="new-password" />
            @if (pwForm.hasError('mismatch') && pwForm.controls.confirm.touched) {
              <p class="field-error" role="alert">The passwords don’t match.</p>
            }
          </div>
        </div>
        <div class="flex justify-end">
          <button type="submit" class="btn-primary" [disabled]="busy()">Update password</button>
        </div>
      </form>

      <!-- Notifications -->
      @if (auth.user()?.email) {
        <section class="card-pad" aria-labelledby="notif-heading">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 id="notif-heading" class="text-xl font-bold">✉️ Email notifications</h2>
              <p class="mt-1 text-sm text-ink-500">Get an email when a draw is done or an organiser needs you. Emails never reveal who you’re gifting.</p>
            </div>
            <button
              type="button"
              role="switch"
              class="relative h-7 w-12 shrink-0 rounded-full transition"
              [class.bg-ember-500]="auth.user()?.emailNotifications"
              [class.bg-ink-300]="!auth.user()?.emailNotifications"
              [attr.aria-checked]="auth.user()?.emailNotifications"
              aria-labelledby="notif-heading"
              (click)="toggleEmail()"
              [disabled]="busy()"
            >
              <span
                class="absolute top-1 left-1 size-5 rounded-full bg-white shadow transition"
                [class.translate-x-5]="auth.user()?.emailNotifications"
              ></span>
            </button>
          </div>
        </section>
      }

      <!-- Sessions -->
      <section class="card-pad" aria-labelledby="sessions-heading">
        <h2 id="sessions-heading" class="text-xl font-bold">💻 Devices</h2>
        <p class="mt-1 text-sm text-ink-500">Signed in on a shared or lost device? Sign out everywhere except here.</p>
        <div class="mt-4 flex flex-wrap gap-2">
          <button class="btn-secondary" (click)="signOutOthers()" [disabled]="busy()">Sign out other devices</button>
          <button class="btn-danger" (click)="auth.logout()">Sign out</button>
        </div>
      </section>
    </div>
  `,
})
export class Settings {
  protected readonly auth = inject(AuthStore);
  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly busy = signal(false);

  protected readonly pwForm = this.fb.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
      confirm: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  async changePassword() {
    if (this.pwForm.invalid) {
      this.pwForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    try {
      const { currentPassword, newPassword } = this.pwForm.getRawValue();
      await this.api.post('/users/me/password', { currentPassword, newPassword });
      this.pwForm.reset();
      this.ui.toast('Password updated. Other devices were signed out.');
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  async toggleEmail() {
    this.busy.set(true);
    try {
      const next = !this.auth.user()?.emailNotifications;
      await this.auth.updateProfile({ emailNotifications: next });
      this.ui.toast(next ? 'Email notifications on' : 'Email notifications off');
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  async signOutOthers() {
    this.busy.set(true);
    try {
      const res = await this.api.post<{ signedOut: number }>('/users/me/sign-out-others');
      this.ui.toast(res.signedOut ? `Signed out ${res.signedOut} other session${res.signedOut === 1 ? '' : 's'}` : 'No other devices were signed in');
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
