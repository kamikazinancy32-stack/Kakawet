/**
 * Group members. Admins can approve, promote/demote, remove, and create
 * "managed profiles" for children or relatives without an email address.
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import type { GroupDetail, ManagedProfileCredentials, Member } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { FieldError } from '../../shared/form-utils';
import { Avatar, CopyButton, ErrorState, Loading } from '../../shared/ui';

@Component({
  selector: 'app-group-members',
  imports: [RouterLink, ReactiveFormsModule, FieldError, Avatar, CopyButton, ErrorState, Loading],
  template: `
    <div class="page">
      <a [routerLink]="['/groups', groupId()]" class="text-sm font-semibold text-ink-500 hover:text-ink-900">← {{ group.value()?.group?.name ?? 'Group' }}</a>

      <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="eyebrow">Members</p>
          <h1 class="mt-1 text-3xl font-bold">Who’s in the circle</h1>
        </div>
        @if (activeCount()) {
          <p class="text-sm font-semibold text-ink-500">👥 {{ activeCount() }} active</p>
        }
      </div>

      @if (members.isLoading() && !members.hasValue()) {
        <app-loading label="Loading members…" />
      } @else if (members.error()) {
        <app-error-state class="mt-6 block" />
      } @else {
        <div class="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]">
          <div class="space-y-6">
            @if (pending().length) {
              <section class="card-pad ring-2 ring-gold-400/50" aria-labelledby="pending-heading">
                <h2 id="pending-heading" class="text-lg font-bold">⏳ Waiting for approval</h2>
                <ul class="mt-3 divide-y divide-ink-900/5">
                  @for (m of pending(); track m.membershipId) {
                    <li class="flex items-center gap-3 py-3">
                      <app-avatar [name]="m.displayName" [src]="m.avatarUrl" />
                      <span class="flex-1 font-semibold">{{ m.displayName }}</span>
                      <button class="btn-primary btn-sm" (click)="approve(m)" [disabled]="busy()">Approve</button>
                      <button class="btn-danger btn-sm" (click)="remove(m)" [disabled]="busy()">Decline</button>
                    </li>
                  }
                </ul>
              </section>
            }

            <section class="card overflow-hidden" aria-label="Active members">
              <ul class="divide-y divide-ink-900/5">
                @for (m of active(); track m.membershipId) {
                  <li class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:px-6">
                    <div class="flex min-w-0 flex-1 items-center gap-3">
                      <app-avatar [name]="m.displayName" [src]="m.avatarUrl" />
                      <div class="min-w-0">
                        <p class="truncate font-semibold">
                          {{ m.displayName }}
                          @if (m.isMe) {
                            <span class="text-ink-500">(you)</span>
                          }
                        </p>
                        <div class="mt-1 flex flex-wrap gap-1">
                          @if (m.role === 'ADMIN') {
                            <span class="chip bg-ember-100 text-ember-700">★ Admin</span>
                          }
                          @if (m.isManaged) {
                            <span class="chip bg-night-100 text-night-700">🧒 Managed profile</span>
                          }
                          @if (m.awaitingFirstSignIn) {
                            <span class="chip bg-gold-100 text-gold-500">Awaiting first sign-in</span>
                          }
                        </div>
                      </div>
                    </div>
                    @if (isAdmin() && !m.isMe) {
                      <div class="flex flex-wrap gap-2 sm:justify-end">
                        @if (!m.isManaged) {
                          @if (m.role === 'MEMBER') {
                            <button class="btn-secondary btn-sm" (click)="setRole(m, 'ADMIN')" [disabled]="busy()">Make admin</button>
                          } @else {
                            <button class="btn-secondary btn-sm" (click)="setRole(m, 'MEMBER')" [disabled]="busy()">Remove admin</button>
                          }
                        } @else {
                          <button class="btn-secondary btn-sm" (click)="resetCode(m)" [disabled]="busy()">New access code</button>
                        }
                        <button class="btn-danger btn-sm" (click)="remove(m)" [disabled]="busy()">Remove</button>
                      </div>
                    }
                  </li>
                }
              </ul>
            </section>
          </div>

          @if (isAdmin()) {
            <aside class="space-y-6">
              @if (credentials(); as c) {
                <!-- Shown ONCE: the server only keeps a hash of the access code. -->
                <section class="night-panel animate-pop-in p-6" aria-live="polite">
                  <p class="eyebrow !text-gold-300">Sign-in details for {{ c.displayName }}</p>
                  <dl class="mt-4 space-y-3">
                    <div>
                      <dt class="text-xs font-semibold text-white/60 uppercase">Username</dt>
                      <dd class="flex items-center justify-between gap-2">
                        <span class="font-mono text-lg">{{ c.username }}</span>
                        <app-copy-button [value]="c.username" />
                      </dd>
                    </div>
                    <div>
                      <dt class="text-xs font-semibold text-white/60 uppercase">One-time access code</dt>
                      <dd class="flex items-center justify-between gap-2">
                        <span class="font-mono text-lg font-bold tracking-wider whitespace-nowrap text-gold-300 sm:text-xl">{{ c.accessCode }}</span>
                        <app-copy-button [value]="c.accessCode" />
                      </dd>
                    </div>
                  </dl>
                  <p class="mt-4 text-sm text-white/75">
                    Give these to {{ c.displayName }}. On their first sign-in they must choose their <strong>own private password</strong>,
                    and this code stops working. That way nobody - not even you - can peek at their secret assignment.
                  </p>
                  <p class="mt-2 text-xs text-white/50">This code won’t be shown again.</p>
                  <button class="btn-gold btn-sm mt-4" (click)="credentials.set(null)">I’ve saved it</button>
                </section>
              }

              <section class="card-pad" aria-labelledby="managed-heading">
                <h2 id="managed-heading" class="text-lg font-bold">🧒 Add a managed profile</h2>
                <p class="mt-1 text-sm text-ink-500">For children or relatives without an email address. They’ll sign in with a username and a one-time code.</p>
                <form class="mt-4 space-y-3" [formGroup]="managedForm" (ngSubmit)="createManaged()">
                  <div>
                    <label class="label" for="managed-name">Their name</label>
                    <input id="managed-name" class="input" formControlName="displayName" placeholder="e.g. Amani" maxlength="60" />
                    <app-field-error [control]="managedForm.controls.displayName" label="Name" />
                  </div>
                  <button type="submit" class="btn-primary w-full" [disabled]="busy()">Create profile</button>
                </form>
              </section>

              <section class="card-pad text-sm text-ink-500">
                <p>
                  Want to invite people with their own accounts?
                  <a [routerLink]="['/groups', groupId()]" class="link">Create an invitation</a> on the group page.
                </p>
              </section>
            </aside>
          }
        </div>
      }
    </div>
  `,
})
export class GroupMembers {
  readonly groupId = input.required<string>();

  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly group = httpResource<{ group: GroupDetail }>(() => `/api/groups/${this.groupId()}`);
  protected readonly members = httpResource<{ members: Member[] }>(() => `/api/groups/${this.groupId()}/members`);

  protected readonly isAdmin = computed(() => this.group.value()?.group.myRole === 'ADMIN');
  protected readonly active = computed(() => (this.members.value()?.members ?? []).filter((m) => m.status === 'ACTIVE'));
  protected readonly pending = computed(() => (this.members.value()?.members ?? []).filter((m) => m.status === 'PENDING'));
  protected readonly activeCount = computed(() => this.active().length);

  protected readonly busy = signal(false);
  protected readonly credentials = signal<ManagedProfileCredentials | null>(null);

  protected readonly managedForm = this.fb.group({
    displayName: ['', [Validators.required, Validators.maxLength(60)]],
  });

  private async run(action: () => Promise<void>) {
    this.busy.set(true);
    try {
      await action();
      this.members.reload();
      this.group.reload();
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  approve(m: Member) {
    return this.run(async () => {
      await this.api.post(`/groups/${this.groupId()}/members/${m.membershipId}/approve`);
      this.ui.toast(`${m.displayName} is now a member 🎉`);
    });
  }

  setRole(m: Member, role: 'ADMIN' | 'MEMBER') {
    return this.run(async () => {
      await this.api.patch(`/groups/${this.groupId()}/members/${m.membershipId}`, { role });
      this.ui.toast(role === 'ADMIN' ? `${m.displayName} is now an admin` : `${m.displayName} is no longer an admin`);
    });
  }

  async remove(m: Member) {
    const ok = await this.ui.confirm({
      title: m.status === 'PENDING' ? `Decline ${m.displayName}?` : `Remove ${m.displayName}?`,
      message:
        m.status === 'PENDING'
          ? 'They will not join the group.'
          : 'They lose access to this group and leave any exchange that hasn’t been drawn yet.',
      confirmLabel: m.status === 'PENDING' ? 'Decline' : 'Remove',
      danger: true,
    });
    if (!ok) return;
    await this.run(async () => {
      await this.api.delete(`/groups/${this.groupId()}/members/${m.membershipId}`);
      this.ui.toast(`${m.displayName} was removed`);
    });
  }

  async createManaged() {
    if (this.managedForm.invalid) {
      this.managedForm.markAllAsTouched();
      return;
    }
    await this.run(async () => {
      const res = await this.api.post<ManagedProfileCredentials>(`/groups/${this.groupId()}/managed-profiles`, {
        displayName: this.managedForm.getRawValue().displayName.trim(),
      });
      this.credentials.set(res);
      this.managedForm.reset();
      this.ui.toast(`Profile created for ${res.displayName}`);
    });
  }

  async resetCode(m: Member) {
    const ok = await this.ui.confirm({
      title: `New access code for ${m.displayName}?`,
      message: 'Their current password stops working and they are signed out everywhere. They will choose a new private password with the code.',
      confirmLabel: 'Generate new code',
    });
    if (!ok) return;
    await this.run(async () => {
      const res = await this.api.post<ManagedProfileCredentials>(`/groups/${this.groupId()}/managed-profiles/${m.userId}/reset-code`);
      this.credentials.set(res);
    });
  }
}
