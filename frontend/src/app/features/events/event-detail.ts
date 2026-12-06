/**
 * Event details: the hub for one gift exchange.
 * What you see depends on the event's phase and on whether you're an organiser.
 *
 * Privacy reminder: the organiser panel shows only COUNTS and readiness -
 * the API has no way to return who is gifting whom, even for admins.
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { formatBudget, formatInZone, GAME_MODE_LABEL } from '../../core/format';
import type { EventDetail, Member, MyAssignment, Participant, Turn } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { Avatar, Countdown, ErrorState, Loading, Sparkles, StatusBadge } from '../../shared/ui';

const ADJUSTABLE = ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'SCHEDULED'];

@Component({
  selector: 'app-event-detail',
  imports: [RouterLink, FormsModule, Avatar, Countdown, ErrorState, Loading, Sparkles, StatusBadge],
  template: `
    <div class="page">
      @if (detail.isLoading() && !detail.hasValue()) {
        <app-loading label="Loading event…" />
      } @else if (detail.error() || !detail.hasValue()) {
        <app-error-state title="Event not found" message="It may have been removed, or you may not be a member of its group.">
          <a routerLink="/groups" class="btn-secondary mt-4">Back to groups</a>
        </app-error-state>
      } @else {
        @let d = detail.value()!;
        @let e = d.event;

        <!-- Hero -->
        <section class="night-panel p-6 sm:p-10">
          <app-sparkles [count]="12" />
          <div class="relative">
            <a [routerLink]="['/groups', d.group.id]" class="text-sm font-semibold text-white/60 hover:text-white">← {{ d.group.name }}</a>
            <div class="mt-4 flex flex-wrap items-center gap-2">
              <app-status-badge [status]="e.status" />
              <span class="chip bg-white/10 text-white">{{ e.gameMode === 'SECRET_SANTA' ? '🎅' : '🐘' }} {{ modeLabel[e.gameMode] }}</span>
              <span class="chip bg-white/10 text-white">💰 {{ budget() }}</span>
            </div>
            <h1 class="mt-3 text-3xl font-extrabold sm:text-5xl">{{ e.name }}</h1>
            @if (e.description) {
              <p class="mt-3 max-w-2xl text-white/75">{{ e.description }}</p>
            }
            @if (e.status === 'REGISTRATION_CLOSED') {
              <!-- Registration ended but the participant list isn't valid yet (e.g. odd count): no countdown, explain the pause. -->
              <div class="mt-8 inline-flex items-center gap-3 rounded-2xl bg-gold-400/15 px-4 py-3 text-sm text-gold-300 ring-1 ring-gold-400/30">
                <span class="text-lg" aria-hidden="true">⏸️</span>
                <span><strong class="text-white">The draw is on hold</strong> until the organiser adjusts the participant list.</span>
              </div>
            } @else if (milestone(); as m) {
              <div class="mt-8">
                <p class="mb-2 text-xs font-bold tracking-[0.14em] text-gold-300 uppercase">{{ m.label }}</p>
                <app-countdown [target]="m.at" />
              </div>
            }
          </div>
        </section>

        <div class="mt-6 grid gap-6 lg:grid-cols-3">
          <div class="space-y-6 lg:col-span-2">
            <!-- Primary, phase-aware card -->
            @if (e.status === 'CANCELLED') {
              <div class="card-pad">
                <h2 class="text-xl font-bold">This event was cancelled</h2>
                <p class="mt-1 text-sm text-ink-500">No draw will take place.</p>
              </div>
            } @else if (drawn()) {
              @if (!d.isParticipant) {
                <div class="card-pad">
                  <h2 class="text-xl font-bold">The draw is done 🎉</h2>
                  <p class="mt-1 text-sm text-ink-500">You weren't a participant in this exchange.</p>
                </div>
              } @else if (e.gameMode === 'SECRET_SANTA') {
                <div class="card-pad">
                  <p class="eyebrow">Your private corner</p>
                  <h2 class="mt-1 text-2xl font-bold">The draw is done - your secret is waiting 🤫</h2>
                  <div class="mt-5 grid gap-3 sm:grid-cols-2">
                    <div class="rounded-2xl bg-cream-100 p-4">
                      <p class="text-xs font-bold tracking-wider text-ink-500 uppercase">Your assignment</p>
                      <p class="mt-1 text-lg font-bold">{{ mine.value()?.assigned ? '✅ Assigned' : '⏳ Not assigned yet' }}</p>
                    </div>
                    <div class="rounded-2xl bg-cream-100 p-4">
                      <p class="text-xs font-bold tracking-wider text-ink-500 uppercase">Has someone picked you?</p>
                      <p class="mt-1 text-lg font-bold">{{ mine.value()?.picked ? "🎁 You've been picked" : '⏳ Not yet' }}</p>
                      <p class="text-xs text-ink-500">We'll never tell you who.</p>
                    </div>
                  </div>
                  <div class="mt-5 flex flex-col gap-2 sm:flex-row">
                    <a [routerLink]="['/events', e.id, 'reveal']" class="btn-primary">
                      {{ mine.value()?.revealed ? 'See who you’re gifting' : '✨ Reveal your recipient' }}
                    </a>
                    @if (mine.value()?.revealed) {
                      <a [routerLink]="['/events', e.id, 'recipient']" class="btn-secondary">Their wishlist &amp; your progress</a>
                    }
                  </div>
                </div>
              } @else {
                <div class="card-pad">
                  <p class="eyebrow">White Elephant</p>
                  <h2 class="mt-1 text-2xl font-bold">Turn order</h2>
                  <p class="mt-1 text-sm text-ink-500">
                    Everyone brings one wrapped gift. In this order, each person unwraps a gift from the pile or steals one already opened.
                  </p>
                  <ol class="mt-4 space-y-2">
                    @for (t of turns.value()?.turns ?? []; track t.position) {
                      <li class="flex items-center gap-3 rounded-2xl p-2" [class]="t.isMe ? 'bg-ember-50 ring-2 ring-ember-500' : 'bg-cream-100'">
                        <span class="grid size-8 place-items-center rounded-full bg-night-900 text-sm font-bold text-white">{{ t.position }}</span>
                        <app-avatar [name]="t.displayName" [src]="t.avatarUrl" size="sm" />
                        <span class="font-semibold">{{ t.displayName }}</span>
                        @if (t.isMe) {
                          <span class="chip ml-auto bg-ember-500 text-white">You</span>
                        }
                      </li>
                    }
                  </ol>
                </div>
              }
            } @else {
              <div class="card-pad">
                @if (d.isParticipant) {
                  <p class="eyebrow">You're in! 🎉</p>
                  <h2 class="mt-1 text-2xl font-bold">Help your gifter out</h2>
                  <p class="mt-1 text-sm text-ink-500">
                    You have {{ d.myWishlistItemCount }} {{ d.myWishlistItemCount === 1 ? 'idea' : 'ideas' }} on your wishlist.
                  </p>
                  @if (e.wishlistRequired && d.myWishlistItemCount === 0) {
                    <p class="mt-3 rounded-xl bg-gold-100 px-3 py-2 text-sm font-medium text-ink-900">
                      📝 This exchange asks everyone for a wishlist - add at least one idea.
                    </p>
                  }
                  <div class="mt-5 flex flex-col gap-2 sm:flex-row">
                    <a [routerLink]="['/events', e.id, 'wishlist']" class="btn-primary">Build your wishlist</a>
                    @if (d.canLeave) {
                      <button class="btn-ghost" [disabled]="busy()" (click)="leave()">Leave event</button>
                    }
                  </div>
                } @else if (d.canJoin) {
                  <p class="eyebrow">Registration is open</p>
                  <h2 class="mt-1 text-2xl font-bold">Want in on the fun?</h2>
                  <p class="mt-1 text-sm text-ink-500">Join before {{ fmt(e.registrationClosesAt, e.timezone) }}.</p>
                  <button class="btn-primary mt-5" [disabled]="busy()" (click)="join()">🎁 Join this exchange</button>
                } @else if (e.status === 'REGISTRATION_OPEN' && !d.registrationWindowOpen) {
                  <h2 class="text-xl font-bold">Registration opens soon</h2>
                  <p class="mt-1 text-sm text-ink-500">Come back on {{ fmt(e.registrationOpensAt, e.timezone) }} to join.</p>
                } @else if (e.status === 'DRAFT') {
                  <h2 class="text-xl font-bold">This event is a draft</h2>
                  <p class="mt-1 text-sm text-ink-500">Only organisers can see it. Publish it to invite members.</p>
                } @else {
                  <h2 class="text-xl font-bold">Registration is closed</h2>
                  <p class="mt-1 text-sm text-ink-500">Ask an organiser if you'd still like to take part.</p>
                }
                @if (e.status === 'REGISTRATION_CLOSED') {
                  <div class="mt-6 flex items-start gap-3 rounded-2xl bg-gold-100 p-4 text-sm text-ink-700" role="status">
                    <span class="text-xl" aria-hidden="true">⏸️</span>
                    <p>
                      <strong>The draw is on hold.</strong> {{ drawProblem() }} It will run automatically as soon as an organiser fixes
                      this.
                    </p>
                  </div>
                } @else if (e.status !== 'DRAFT') {
                  <div class="mt-6 flex items-start gap-3 rounded-2xl bg-night-100 p-4 text-sm text-night-800">
                    <span class="text-xl" aria-hidden="true">🎲</span>
                    <p>
                      <strong>The draw happens automatically</strong> on {{ fmt(e.drawAt, e.timezone) }}. Nobody presses a button - not even
                      the organisers - so it's fair for everyone.
                    </p>
                  </div>
                }
              </div>
            }

            <!-- Participants -->
            <section class="card-pad">
              <div class="flex items-center justify-between">
                <h2 class="text-lg font-bold">Participants</h2>
                <span class="chip bg-ink-900/5 text-ink-700">{{ participantList().length }}</span>
              </div>
              @if (participantList().length === 0) {
                <p class="mt-3 text-sm text-ink-500">Nobody has joined yet.</p>
              } @else {
                <ul class="mt-4 divide-y divide-ink-900/5">
                  @for (p of participantList(); track p.participantId) {
                    <li class="flex items-center gap-3 py-2.5">
                      <app-avatar [name]="p.displayName" [src]="p.avatarUrl" size="sm" />
                      <span class="font-medium">{{ p.displayName }}</span>
                      @if (p.isMe) {
                        <span class="chip bg-ember-100 text-ember-700">You</span>
                      }
                      <span class="ml-auto text-xs" [class]="p.hasWishlist ? 'text-mint-600' : 'text-ink-300'">
                        {{ p.hasWishlist ? '✓ Wishlist ready' : 'No wishlist yet' }}
                      </span>
                      @if (d.isAdmin && canAdjust()) {
                        <button class="btn-ghost btn-sm" [disabled]="busy()" (click)="removeParticipant(p)" [attr.aria-label]="'Remove ' + p.displayName">✕</button>
                      }
                    </li>
                  }
                </ul>
              }
            </section>
          </div>

          <!-- Sidebar -->
          <aside class="space-y-6">
            <section class="card-pad">
              <h2 class="text-lg font-bold">Key dates</h2>
              <dl class="mt-3 space-y-3 text-sm">
                <div><dt class="text-ink-500">Registration opens</dt><dd class="font-semibold">{{ fmt(e.registrationOpensAt, e.timezone) }}</dd></div>
                <div><dt class="text-ink-500">Registration closes</dt><dd class="font-semibold">{{ fmt(e.registrationClosesAt, e.timezone) }}</dd></div>
                <div><dt class="text-ink-500">Draw</dt><dd class="font-semibold">{{ fmt(e.drawAt, e.timezone) }}</dd></div>
                <div><dt class="text-ink-500">Gift exchange</dt><dd class="font-semibold">{{ fmt(e.exchangeAt, e.timezone) }}</dd></div>
                <div><dt class="text-ink-500">Wishlists lock</dt><dd class="font-semibold">{{ fmt(e.wishlistLocksAt, e.timezone) }}</dd></div>
              </dl>
            </section>

            @if (d.isAdmin) {
              <section class="card-pad space-y-4 ring-2 ring-night-100">
                <div>
                  <p class="eyebrow !text-night-600">Organiser tools</p>
                  <p class="mt-1 text-sm text-ink-500">Even organisers can't peek 🤫 - assignments are never shown to anyone but the giver.</p>
                </div>

                @if (e.status !== 'CANCELLED' && e.status !== 'EXCHANGE_COMPLETED') {
                  <div class="rounded-2xl p-4" [class]="drawProblem() ? 'bg-gold-100' : 'bg-mint-100'">
                    <p class="text-xs font-bold tracking-wider uppercase" [class]="drawProblem() ? 'text-ink-900' : 'text-mint-600'">Draw readiness</p>
                    <p class="mt-1 text-2xl font-bold">{{ d.draw.participantCount }} <span class="text-sm font-medium">participants</span></p>
                    @if (drawProblem(); as problem) {
                      <p class="mt-2 text-sm font-semibold text-ink-900" role="alert">⚠️ {{ problem }}</p>
                    } @else if (drawn()) {
                      <p class="mt-1 text-sm text-mint-600">Draw completed ✓</p>
                    } @else {
                      <p class="mt-1 text-sm text-mint-600">Ready for the draw ✓</p>
                    }
                  </div>
                }

                @if (d.isAdmin && canAdjust()) {
                  <div>
                    <label class="label" for="addp">Add a participant</label>
                    <div class="flex gap-2">
                      <select id="addp" class="input" [(ngModel)]="selectedMember">
                        <option value="">Choose a member…</option>
                        @for (m of addableMembers(); track m.userId) {
                          <option [value]="m.userId">{{ m.displayName }}</option>
                        }
                      </select>
                      <button class="btn-dark btn-sm shrink-0" [disabled]="!selectedMember() || busy()" (click)="addParticipant()">Add</button>
                    </div>
                    @if (addableMembers().length === 0) {
                      <p class="hint">Every active member is already participating.</p>
                    }
                  </div>
                }

                <div class="flex flex-col gap-2">
                  @if (e.status === 'DRAFT') {
                    <button class="btn-primary" [disabled]="busy()" (click)="publish()">🚀 Publish event</button>
                  }
                  @if (e.status !== 'CANCELLED' && e.status !== 'EXCHANGE_COMPLETED') {
                    <a [routerLink]="['/events', e.id, 'edit']" class="btn-secondary">Edit event</a>
                    <button class="btn-danger" [disabled]="busy()" (click)="cancel()">Cancel event</button>
                  }
                </div>
              </section>
            }
          </aside>
        </div>
      }
    </div>
  `,
})
export class EventDetailPage {
  readonly eventId = input.required<string>();

  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  protected readonly modeLabel = GAME_MODE_LABEL;
  protected readonly busy = signal(false);
  protected readonly selectedMember = signal('');

  protected readonly detail = httpResource<EventDetail>(() => `/api/events/${this.eventId()}`);
  protected readonly participants = httpResource<{ participants: Participant[] }>(() => `/api/events/${this.eventId()}/participants`);

  private readonly event = computed(() => (this.detail.hasValue() ? this.detail.value().event : null));
  protected readonly drawn = computed(() => ['DRAW_COMPLETED', 'EXCHANGE_COMPLETED'].includes(this.event()?.status ?? ''));
  protected readonly canAdjust = computed(() => ADJUSTABLE.includes(this.event()?.status ?? ''));
  protected readonly participantList = computed(() => this.participants.value()?.participants ?? []);

  /** My own private assignment status - only requested when I'm a Secret Santa participant after the draw. */
  protected readonly mine = httpResource<MyAssignment>(() => {
    const d = this.detail.hasValue() ? this.detail.value() : undefined;
    return d?.isParticipant && d.event.gameMode === 'SECRET_SANTA' && this.drawn() ? `/api/events/${this.eventId()}/my-assignment` : undefined;
  });

  protected readonly turns = httpResource<{ turns: Turn[] }>(() =>
    this.event()?.gameMode === 'WHITE_ELEPHANT' && this.drawn() ? `/api/events/${this.eventId()}/turn-order` : undefined,
  );

  /** Group members (admin only, while participants can still change) for the "add participant" picker. */
  private readonly members = httpResource<{ members: Member[] }>(() => {
    const d = this.detail.hasValue() ? this.detail.value() : undefined;
    return d?.isAdmin && this.canAdjust() ? `/api/groups/${d.group.id}/members` : undefined;
  });
  protected readonly addableMembers = computed(() => {
    const taken = new Set(this.participantList().map((p) => p.userId));
    return (this.members.value()?.members ?? []).filter((m) => m.status === 'ACTIVE' && !taken.has(m.userId));
  });

  protected readonly budget = computed(() => {
    const e = this.event();
    return e ? formatBudget(e.budgetMinCents, e.budgetMaxCents, e.currency) : '';
  });

  protected readonly drawProblem = computed(() => {
    const d = this.detail.hasValue() ? this.detail.value() : undefined;
    if (!d || this.drawn()) return null;
    return d.event.drawBlockedReason ?? (d.draw.isValid ? null : d.draw.message);
  });

  /** The next thing to count down to, depending on the phase. */
  protected readonly milestone = computed(() => {
    const e = this.event();
    if (!e) return null;
    const now = Date.now();
    switch (e.status) {
      case 'DRAFT':
      case 'REGISTRATION_OPEN':
        return new Date(e.registrationOpensAt).getTime() > now
          ? { label: 'Registration opens in', at: e.registrationOpensAt }
          : { label: 'Registration closes in', at: e.registrationClosesAt };
      case 'SCHEDULED':
        return { label: 'The draw happens in', at: e.drawAt };
      case 'DRAW_COMPLETED':
        return { label: 'Gift exchange in', at: e.exchangeAt };
      default:
        return null;
    }
  });

  protected fmt(iso: string, tz: string) {
    return formatInZone(iso, tz);
  }

  private reloadAll() {
    this.detail.reload();
    this.participants.reload();
    this.members.reload();
  }

  /** Runs an API call with busy state + friendly error toasts. */
  private async run(action: () => Promise<unknown>, success: string) {
    this.busy.set(true);
    try {
      await action();
      this.ui.toast(success);
      this.reloadAll();
      return true;
    } catch (err) {
      this.ui.error(errorMessage(err));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  join() {
    return this.run(() => this.api.post(`/events/${this.eventId()}/join`), "You're in! Now add a wishlist 🎁");
  }

  async leave() {
    const ok = await this.ui.confirm({ title: 'Leave this event?', message: 'Your wishlist for this event will be deleted.', confirmLabel: 'Leave', danger: true });
    if (ok) await this.run(() => this.api.post(`/events/${this.eventId()}/leave`), 'You left the event');
  }

  async publish() {
    const ok = await this.ui.confirm({
      title: 'Publish this event?',
      message: 'Group members will be notified and can start joining. The draw will run automatically at the scheduled time.',
      confirmLabel: 'Publish',
    });
    if (ok) await this.run(() => this.api.post(`/events/${this.eventId()}/publish`), 'Event published 🚀');
  }

  async cancel() {
    const ok = await this.ui.confirm({
      title: 'Cancel this event?',
      message: 'Participants will be notified and no draw will happen. This cannot be undone.',
      confirmLabel: 'Cancel event',
      cancelLabel: 'Keep it',
      danger: true,
    });
    if (ok) await this.run(() => this.api.post(`/events/${this.eventId()}/cancel`), 'Event cancelled');
  }

  async addParticipant() {
    const userId = this.selectedMember();
    if (!userId) return;
    if (await this.run(() => this.api.post(`/events/${this.eventId()}/participants`, { userId }), 'Participant added')) {
      this.selectedMember.set('');
    }
  }

  async removeParticipant(p: Participant) {
    const ok = await this.ui.confirm({
      title: `Remove ${p.displayName}?`,
      message: 'They will be taken out of this exchange and their wishlist for it will be deleted.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (ok) await this.run(() => this.api.delete(`/events/${this.eventId()}/participants/${p.participantId}`), 'Participant removed');
  }
}
