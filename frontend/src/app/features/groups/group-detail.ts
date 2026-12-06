/**
 * Group home: header, events, and (for admins) invitations + group settings.
 *
 * Remember: hiding admin panels for members is only for a tidy UI. The API
 * itself refuses admin actions from non-admins (403).
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorCode, errorMessage } from '../../core/api';
import { formatBudget, formatInZone, GAME_MODE_LABEL } from '../../core/format';
import type { CreatedInvitation, EventListItem, GroupDetail, Invitation } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { FieldError, orNull } from '../../shared/form-utils';
import { CopyButton, EmptyState, ErrorState, Loading, Sparkles, StatusBadge } from '../../shared/ui';

@Component({
  selector: 'app-group-detail',
  imports: [RouterLink, ReactiveFormsModule, FieldError, CopyButton, EmptyState, ErrorState, Loading, Sparkles, StatusBadge],
  template: `
    <div class="page">
      <a routerLink="/groups" class="text-sm font-semibold text-ink-500 hover:text-ink-900">← Groups</a>

      @if (group.isLoading() && !group.hasValue()) {
        <app-loading />
      } @else if (group.error()) {
        <app-error-state class="mt-6 block" title="Group not found" message="It may not exist, or you are not a member of it.">
          <a routerLink="/groups" class="btn-secondary mt-4">Back to my groups</a>
        </app-error-state>
      } @else if (g(); as g) {
        <!-- Header -->
        <section class="night-panel mt-4 p-6 sm:p-10">
          <app-sparkles [count]="10" />
          <div class="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div class="flex flex-wrap gap-2">
                <span class="chip bg-white/10 text-white">{{ g.myRole === 'ADMIN' ? '★ You are an admin' : 'Member' }}</span>
                @if (g.status === 'ARCHIVED') {
                  <span class="chip bg-gold-400 text-night-950">Archived</span>
                }
              </div>
              <h1 class="mt-3 text-3xl font-bold sm:text-5xl">{{ g.name }}</h1>
              @if (g.description) {
                <p class="mt-2 max-w-xl text-white/70">{{ g.description }}</p>
              }
              <a [routerLink]="['/groups', g.id, 'members']" class="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-gold-300 hover:text-gold-400">
                👥 {{ g.memberCount }} {{ g.memberCount === 1 ? 'member' : 'members' }}
                @if (isAdmin() && g.pendingCount > 0) {
                  <span class="chip bg-ember-500 text-white">{{ g.pendingCount }} waiting</span>
                }
                →
              </a>
            </div>
            @if (isAdmin() && g.status === 'ACTIVE') {
              <a [routerLink]="['/groups', g.id, 'events', 'new']" class="btn-gold self-start sm:self-auto">＋ New gift exchange</a>
            }
          </div>
        </section>

        <div class="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
          <!-- Events -->
          <section aria-labelledby="events-heading">
            <h2 id="events-heading" class="text-2xl font-bold">Gift exchanges</h2>
            <div class="mt-4 space-y-3">
              @if (events.isLoading() && !events.hasValue()) {
                <app-loading label="Loading events…" />
              } @else if (eventList().length === 0) {
                <app-empty-state
                  icon="🎄"
                  title="No gift exchanges yet"
                  [message]="isAdmin() ? 'Create the first exchange - pick a date, a budget and let Kakawet do the drawing.' : 'When an admin creates an exchange, it will appear here.'"
                >
                  @if (isAdmin() && g.status === 'ACTIVE') {
                    <a [routerLink]="['/groups', g.id, 'events', 'new']" class="btn-primary">Create an exchange</a>
                  }
                </app-empty-state>
              } @else {
                @for (e of eventList(); track e.id) {
                  <a [routerLink]="['/events', e.id]" class="card-pad group flex animate-fade-up flex-col gap-3 transition hover:shadow-(--shadow-lift) sm:flex-row sm:items-center">
                    <div class="grid size-14 shrink-0 place-items-center rounded-2xl bg-ember-50 text-2xl" aria-hidden="true">
                      {{ e.gameMode === 'WHITE_ELEPHANT' ? '🐘' : '🎅' }}
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <h3 class="font-bold group-hover:text-ember-600">{{ e.name }}</h3>
                        <app-status-badge [status]="e.status" />
                        @if (e.isParticipant) {
                          <span class="chip bg-mint-100 text-mint-600">✓ You’re in</span>
                        }
                      </div>
                      <p class="mt-1 text-xs text-ink-500">
                        {{ modeLabel[e.gameMode] }} · Exchange {{ when(e.exchangeAt, e.timezone) }} · {{ budget(e) }}
                      </p>
                    </div>
                    <div class="text-sm font-semibold text-ink-500">👥 {{ e.participantCount }}</div>
                  </a>
                }
              }
            </div>
          </section>

          <!-- Side column -->
          <aside class="space-y-6">
            @if (isAdmin() && g.status === 'ACTIVE') {
              <!-- Invitations -->
              <section class="card-pad" aria-labelledby="inv-heading">
                <h2 id="inv-heading" class="text-xl font-bold">Invite people</h2>
                <p class="mt-1 text-sm text-ink-500">Share a link or a short code. You can revoke it any time.</p>

                @if (created(); as c) {
                  <div class="mt-4 animate-pop-in rounded-2xl bg-gold-100 p-4 ring-1 ring-gold-400/50">
                    <p class="text-sm font-bold">🎉 Invitation ready - copy it now!</p>
                    <p class="mt-1 text-xs text-ink-700">For security we only store a scrambled version, so this link and code <strong>won’t be shown again</strong>.</p>
                    <label class="label mt-3 !text-xs" for="inv-link">Invitation link</label>
                    <div class="flex gap-2">
                      <input id="inv-link" class="input !py-1.5 text-xs" [value]="c.link" readonly (focus)="$any($event.target).select()" />
                      <app-copy-button [value]="c.link" />
                    </div>
                    <div class="mt-3 flex items-center justify-between gap-2">
                      <div>
                        <span class="label !mb-0 !text-xs">Code</span>
                        <span class="font-display text-2xl font-bold tracking-widest">{{ c.code }}</span>
                      </div>
                      <app-copy-button [value]="c.code" label="Copy code" />
                    </div>
                    <button class="btn-ghost btn-sm mt-3" (click)="created.set(null)">Done</button>
                  </div>
                }

                <form class="mt-4 space-y-3" [formGroup]="inviteForm" (ngSubmit)="createInvitation()">
                  <details class="rounded-xl bg-cream-100 p-3 text-sm">
                    <summary class="cursor-pointer font-semibold">Options (label, email, limits)</summary>
                    <div class="mt-3 space-y-3">
                      <div>
                        <label class="label" for="inv-label">Label</label>
                        <input id="inv-label" class="input" formControlName="label" placeholder="e.g. Cousins" maxlength="80" />
                      </div>
                      <div>
                        <label class="label" for="inv-email">Send to email</label>
                        <input id="inv-email" type="email" class="input" formControlName="email" placeholder="name@example.com" />
                        <app-field-error [control]="inviteForm.controls.email" label="Email" />
                      </div>
                      <div class="grid grid-cols-2 gap-3">
                        <div>
                          <label class="label" for="inv-days">Expires after (days)</label>
                          <input id="inv-days" type="number" min="1" max="365" class="input" formControlName="expiresInDays" placeholder="Never" />
                          <app-field-error [control]="inviteForm.controls.expiresInDays" label="Days" />
                        </div>
                        <div>
                          <label class="label" for="inv-uses">Max uses</label>
                          <input id="inv-uses" type="number" min="1" class="input" formControlName="maxUses" placeholder="Unlimited" />
                          <app-field-error [control]="inviteForm.controls.maxUses" label="Max uses" />
                        </div>
                      </div>
                    </div>
                  </details>
                  <button type="submit" class="btn-primary w-full" [disabled]="busy()">✉️ Create invitation</button>
                </form>

                @if (activeInvitations().length || inactiveCount()) {
                  <h3 class="mt-6 text-sm font-bold text-ink-700">Invitations</h3>
                  <ul class="mt-2 divide-y divide-ink-900/5">
                    @for (inv of activeInvitations(); track inv.id) {
                      <li class="flex items-center gap-2 py-2.5 text-sm">
                        <div class="min-w-0 flex-1">
                          <p class="truncate font-semibold">{{ inv.label || inv.email || 'Invitation' }}</p>
                          <p class="text-xs text-ink-500">
                            Used {{ inv.useCount }}{{ inv.maxUses ? ' / ' + inv.maxUses : '' }} ·
                            {{ inv.expiresAt ? 'expires ' + shortDate(inv.expiresAt) : 'no expiry' }}
                          </p>
                        </div>
                        <button class="btn-danger btn-sm" (click)="revoke(inv)" [disabled]="busy()">Revoke</button>
                      </li>
                    }
                  </ul>
                  @if (inactiveCount()) {
                    <p class="mt-2 text-xs text-ink-500">{{ inactiveCount() }} expired, used-up or revoked invitation(s) hidden.</p>
                  }
                }
              </section>
            }

            @if (isAdmin()) {
              <!-- Settings -->
              <section class="card-pad" aria-labelledby="settings-heading">
                <div class="flex items-center justify-between">
                  <h2 id="settings-heading" class="text-xl font-bold">Group settings</h2>
                  @if (!editing() && g.status === 'ACTIVE') {
                    <button class="btn-ghost btn-sm" (click)="startEdit(g)">✏️ Edit</button>
                  }
                </div>
                @if (editing()) {
                  <form class="mt-4 space-y-4" [formGroup]="editForm" (ngSubmit)="saveEdit()">
                    <div>
                      <label class="label" for="g-name">Name</label>
                      <input id="g-name" class="input" formControlName="name" maxlength="80" />
                      <app-field-error [control]="editForm.controls.name" label="Name" />
                    </div>
                    <div>
                      <label class="label" for="g-desc">Description</label>
                      <textarea id="g-desc" class="input min-h-20" formControlName="description" maxlength="500"></textarea>
                    </div>
                    <label class="flex items-center gap-2 text-sm">
                      <input type="checkbox" class="checkbox" formControlName="requireApproval" /> Approve new members manually
                    </label>
                    <div class="flex justify-end gap-2">
                      <button type="button" class="btn-ghost btn-sm" (click)="editing.set(false)">Cancel</button>
                      <button type="submit" class="btn-primary btn-sm" [disabled]="busy()">Save</button>
                    </div>
                  </form>
                } @else {
                  <p class="mt-2 text-sm text-ink-500">
                    New members {{ g.requireApproval ? 'need admin approval' : 'join immediately' }}.
                  </p>
                }
                <div class="mt-5 flex flex-wrap gap-2 border-t border-ink-900/5 pt-4">
                  <a [routerLink]="['/groups', g.id, 'members']" class="btn-secondary btn-sm">Manage members</a>
                  @if (g.status === 'ACTIVE') {
                    <button class="btn-danger btn-sm" (click)="setArchived(true)" [disabled]="busy()">Archive group</button>
                  } @else {
                    <button class="btn-secondary btn-sm" (click)="setArchived(false)" [disabled]="busy()">Reopen group</button>
                  }
                </div>
              </section>
            }

            <section class="card-pad">
              <h2 class="text-base font-bold">Leave this group</h2>
              <p class="mt-1 text-sm text-ink-500">You’ll lose access to its events. Exchanges that were already drawn keep your assignment.</p>
              <button class="btn-danger btn-sm mt-3" (click)="leave()" [disabled]="busy()">Leave group</button>
            </section>
          </aside>
        </div>
      }
    </div>
  `,
})
export class GroupDetailPage {
  readonly groupId = input.required<string>();

  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly group = httpResource<{ group: GroupDetail }>(() => `/api/groups/${this.groupId()}`);
  protected readonly events = httpResource<{ events: EventListItem[] }>(() => `/api/groups/${this.groupId()}/events`);
  // Only admins may list invitations, so we only request them once we know the role.
  protected readonly invitations = httpResource<{ invitations: Invitation[] }>(() =>
    this.isAdmin() ? `/api/groups/${this.groupId()}/invitations` : undefined,
  );

  protected readonly g = computed(() => this.group.value()?.group ?? null);
  protected readonly isAdmin = computed(() => this.g()?.myRole === 'ADMIN');
  protected readonly eventList = computed(() => this.events.value()?.events ?? []);
  protected readonly activeInvitations = computed(() => (this.invitations.value()?.invitations ?? []).filter((i) => i.state === 'ACTIVE'));
  protected readonly inactiveCount = computed(() => (this.invitations.value()?.invitations ?? []).filter((i) => i.state !== 'ACTIVE').length);

  protected readonly busy = signal(false);
  protected readonly editing = signal(false);
  protected readonly created = signal<CreatedInvitation | null>(null);
  protected readonly modeLabel = GAME_MODE_LABEL;

  protected readonly inviteForm = this.fb.group({
    label: [''],
    email: ['', [Validators.email]],
    expiresInDays: [null as number | null, [Validators.min(1), Validators.max(365)]],
    maxUses: [null as number | null, [Validators.min(1)]],
  });

  protected readonly editForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    description: [''],
    requireApproval: [false],
  });

  constructor() {
    // Hide a previously shown code when navigating to another group.
    effect(() => {
      this.groupId();
      this.created.set(null);
      this.editing.set(false);
    });
  }

  protected when(iso: string, tz: string) {
    return formatInZone(iso, tz, false);
  }
  protected budget(e: EventListItem) {
    return formatBudget(e.budgetMinCents, e.budgetMaxCents, e.currency);
  }
  protected shortDate(iso: string) {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  /** Small wrapper: run an API call with busy state + error toast. */
  private async run(action: () => Promise<void>) {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  async createInvitation() {
    if (this.inviteForm.invalid) {
      this.inviteForm.markAllAsTouched();
      return;
    }
    const v = this.inviteForm.getRawValue();
    await this.run(async () => {
      const res = await this.api.post<CreatedInvitation>(`/groups/${this.groupId()}/invitations`, {
        label: orNull(v.label),
        email: orNull(v.email),
        expiresInDays: v.expiresInDays || null,
        maxUses: v.maxUses || null,
      });
      this.created.set(res);
      this.inviteForm.reset();
      this.ui.toast(v.email ? `Invitation created and emailed to ${v.email}` : 'Invitation created');
      this.invitations.reload();
    });
  }

  async revoke(inv: Invitation) {
    const ok = await this.ui.confirm({
      title: 'Revoke this invitation?',
      message: 'The link and code will stop working immediately. People who already joined stay in the group.',
      confirmLabel: 'Revoke',
      danger: true,
    });
    if (!ok) return;
    await this.run(async () => {
      await this.api.delete(`/groups/${this.groupId()}/invitations/${inv.id}`);
      this.ui.toast('Invitation revoked');
      this.invitations.reload();
    });
  }

  startEdit(g: GroupDetail) {
    this.editForm.reset({ name: g.name, description: g.description ?? '', requireApproval: g.requireApproval });
    this.editing.set(true);
  }

  async saveEdit() {
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }
    const v = this.editForm.getRawValue();
    await this.run(async () => {
      await this.api.patch(`/groups/${this.groupId()}`, { name: v.name.trim(), description: orNull(v.description), requireApproval: v.requireApproval });
      this.editing.set(false);
      this.ui.toast('Group updated');
      this.group.reload();
    });
  }

  async setArchived(archive: boolean) {
    if (archive) {
      const ok = await this.ui.confirm({
        title: 'Archive this group?',
        message: 'The group becomes read-only: no new events, invitations or members. You can reopen it later.',
        confirmLabel: 'Archive',
        danger: true,
      });
      if (!ok) return;
    }
    await this.run(async () => {
      await this.api.post(`/groups/${this.groupId()}/${archive ? 'archive' : 'reopen'}`);
      this.ui.toast(archive ? 'Group archived' : 'Group reopened');
      this.group.reload();
    });
  }

  async leave() {
    const ok = await this.ui.confirm({
      title: `Leave ${this.g()?.name ?? 'this group'}?`,
      message: 'You will need a new invitation to come back.',
      confirmLabel: 'Leave group',
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.api.post(`/groups/${this.groupId()}/leave`);
      this.ui.toast('You left the group');
      await this.router.navigateByUrl('/groups');
    } catch (err) {
      // The server protects the last admin - explain what to do instead.
      this.ui.error(
        errorCode(err) === 'LAST_ADMIN'
          ? 'You are the only admin. Make another member an admin on the Members page first.'
          : errorMessage(err),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
