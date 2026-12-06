/**
 * Profile: who you are + your private assignment statuses.
 *
 * "Your assignment" (do I have someone to gift?) and "Has someone picked you?"
 * are two different questions. The API answers the second with a plain
 * true/false - it never says WHO picked you.
 */
import { httpResource } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { formatInZone } from '../../core/format';
import type { AssignmentSummary } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { FieldError, orNull } from '../../shared/form-utils';
import { Avatar, EmptyState, Loading, StatusBadge } from '../../shared/ui';

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, RouterLink, FieldError, Avatar, EmptyState, Loading, StatusBadge],
  template: `
    <div class="page">
      @if (auth.user(); as u) {
        <section class="night-panel p-6 sm:p-10">
          <div class="relative flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
            <app-avatar [name]="u.displayName" [src]="u.avatarUrl" size="xl" />
            <div class="flex-1">
              <p class="eyebrow !text-gold-300">Your profile</p>
              <h1 class="mt-1 text-3xl font-bold sm:text-4xl">{{ u.displayName }}</h1>
              <p class="mt-1 text-white/70">{{ u.email ?? '@' + u.username }}</p>
              <div class="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                <span class="chip bg-white/10 text-white">{{ u.accountType === 'MANAGED' ? '🧒 Managed profile' : '✉️ Personal account' }}</span>
                @if (u.platformRole === 'PLATFORM_ADMIN') {
                  <span class="chip bg-gold-400 text-night-950">🛡️ Platform admin</span>
                }
              </div>
            </div>
            @if (!editing()) {
              <button class="btn-gold" (click)="startEdit()">✏️ Edit profile</button>
            }
          </div>
        </section>

        @if (editing()) {
          <form class="card-pad mt-6 animate-fade-up space-y-4" [formGroup]="form" (ngSubmit)="save()">
            <h2 class="text-xl font-bold">Edit profile</h2>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="label" for="displayName">Display name</label>
                <input id="displayName" class="input" formControlName="displayName" maxlength="60" />
                <app-field-error [control]="form.controls.displayName" label="Display name" />
              </div>
              <div>
                <label class="label" for="avatarUrl">Photo URL <span class="font-normal text-ink-500">(optional)</span></label>
                <input id="avatarUrl" class="input" formControlName="avatarUrl" placeholder="https://…" />
                <app-field-error [control]="form.controls.avatarUrl" label="Photo URL" />
                <p class="hint">A link to an image starting with https://</p>
              </div>
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn-ghost" (click)="editing.set(false)">Cancel</button>
              <button type="submit" class="btn-primary" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save changes' }}</button>
            </div>
          </form>
        }
      }

      <section class="mt-10" aria-labelledby="statuses-heading">
        <h2 id="statuses-heading" class="text-2xl font-bold">My assignment statuses</h2>
        <p class="mt-1 text-sm text-ink-500">Only you can see this. We’ll never reveal who picked you.</p>

        <div class="mt-5">
          @if (assignments.isLoading() && !assignments.hasValue()) {
            <app-loading />
          } @else if (assignments.error()) {
            <p class="text-sm text-ember-700">We couldn’t load your statuses right now.</p>
          } @else if ((assignments.value()?.assignments ?? []).length === 0) {
            <app-empty-state icon="🔮" title="No draws yet" message="Once a gift exchange you joined is drawn, your statuses will appear here." />
          } @else {
            <div class="grid gap-4 md:grid-cols-2">
              @for (a of assignments.value()!.assignments; track a.eventId) {
                <article class="card-pad animate-fade-up">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <h3 class="font-bold">{{ a.eventName }}</h3>
                      <p class="text-xs text-ink-500">{{ a.group.name }} · {{ when(a) }}</p>
                    </div>
                    <app-status-badge [status]="a.eventStatus" />
                  </div>
                  <dl class="mt-4 grid grid-cols-2 gap-3">
                    <div class="rounded-2xl bg-cream-100 p-3">
                      <dt class="text-xs font-semibold text-ink-500">Your assignment</dt>
                      <dd class="mt-1 font-bold" [class.text-mint-600]="a.assigned">{{ a.assigned ? '✓ Assigned' : 'Not assigned yet' }}</dd>
                    </div>
                    <div class="rounded-2xl bg-cream-100 p-3">
                      <dt class="text-xs font-semibold text-ink-500">Has someone picked you?</dt>
                      <dd class="mt-1 font-bold" [class.text-ember-600]="a.picked">{{ a.picked ? '🎉 You’ve been picked' : 'Not yet' }}</dd>
                    </div>
                  </dl>
                  @if (a.assigned) {
                    <a [routerLink]="['/events', a.eventId, 'reveal']" class="btn-secondary btn-sm mt-4">
                      {{ a.revealed ? 'See who I’m gifting' : '✨ Reveal my assignment' }}
                    </a>
                  }
                </article>
              }
            </div>
          }
        </div>
      </section>
    </div>
  `,
})
export class Profile {
  protected readonly auth = inject(AuthStore);
  private readonly ui = inject(UiService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly assignments = httpResource<{ assignments: AssignmentSummary[] }>(() => '/api/me/assignments');
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);

  protected readonly form = this.fb.group({
    displayName: ['', [Validators.required, Validators.maxLength(60)]],
    avatarUrl: ['', [Validators.pattern(/^https?:\/\/.+/i)]],
  });

  protected when(a: AssignmentSummary) {
    return `Exchange ${formatInZone(a.exchangeAt, a.timezone, false)}`;
  }

  startEdit() {
    const u = this.auth.user();
    this.form.reset({ displayName: u?.displayName ?? '', avatarUrl: u?.avatarUrl ?? '' });
    this.editing.set(true);
  }

  async save() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    try {
      const v = this.form.getRawValue();
      await this.auth.updateProfile({ displayName: v.displayName.trim(), avatarUrl: orNull(v.avatarUrl) });
      this.editing.set(false);
      this.ui.toast('Profile updated');
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
