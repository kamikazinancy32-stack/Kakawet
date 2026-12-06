/**
 * Create a group. The backend makes the creator its first administrator.
 */
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import type { GroupDetail } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { FieldError, orNull } from '../../shared/form-utils';

@Component({
  selector: 'app-group-create',
  imports: [ReactiveFormsModule, RouterLink, FieldError],
  template: `
    <div class="page-narrow">
      <a routerLink="/groups" class="text-sm font-semibold text-ink-500 hover:text-ink-900">← Groups</a>
      <p class="eyebrow mt-6">New group</p>
      <h1 class="mt-1 text-3xl font-bold">Start a gift circle</h1>
      <p class="mt-2 text-sm text-ink-500">A group is a private space - only people you invite can see it, its events and wishlists.</p>

      <form class="card-pad mt-6 space-y-5" [formGroup]="form" (ngSubmit)="submit()">
        <div>
          <label class="label" for="name">Group name</label>
          <input id="name" class="input" formControlName="name" placeholder="e.g. The Kamikazi Family" maxlength="80" />
          <app-field-error [control]="form.controls.name" label="Group name" />
        </div>
        <div>
          <label class="label" for="description">Description <span class="font-normal text-ink-500">(optional)</span></label>
          <textarea id="description" class="input min-h-24" formControlName="description" maxlength="500" placeholder="Who is this group for?"></textarea>
          <app-field-error [control]="form.controls.description" label="Description" />
        </div>
        <label class="flex cursor-pointer items-start gap-3 rounded-xl bg-cream-100 p-4">
          <input type="checkbox" class="checkbox mt-0.5" formControlName="requireApproval" />
          <span>
            <span class="block text-sm font-semibold">Approve new members manually</span>
            <span class="hint !mt-0.5 block">People who use an invitation wait until an admin approves them.</span>
          </span>
        </label>
        <div class="flex justify-end gap-2 pt-2">
          <a routerLink="/groups" class="btn-ghost">Cancel</a>
          <button type="submit" class="btn-primary" [disabled]="busy()">{{ busy() ? 'Creating…' : 'Create group' }}</button>
        </div>
      </form>
    </div>
  `,
})
export class GroupCreate {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  protected readonly busy = signal(false);

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    description: ['', [Validators.maxLength(500)]],
    requireApproval: [false],
  });

  async submit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    try {
      const v = this.form.getRawValue();
      const res = await this.api.post<{ group: GroupDetail }>('/groups', {
        name: v.name.trim(),
        description: orNull(v.description),
        requireApproval: v.requireApproval,
      });
      this.ui.toast(`“${res.group.name}” is ready! Now invite your people.`);
      await this.router.navigate(['/groups', res.group.id]);
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
