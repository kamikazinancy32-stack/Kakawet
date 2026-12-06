/**
 * Home screen. One API call (GET /api/dashboard) feeds everything here.
 * `httpResource` exposes the response as signals: value(), isLoading(), error().
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth.store';
import { formatBudget, formatInZone, GAME_MODE_LABEL, progressLabel, relativeTime } from '../../core/format';
import type { AssignmentSummary, Dashboard, EventListItem } from '../../core/models';
import { Avatar, EmptyState, ErrorState, Loading, Sparkles, StatusBadge } from '../../shared/ui';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, Avatar, EmptyState, ErrorState, Loading, Sparkles, StatusBadge],
  template: `
    <div class="page">
      <!-- Greeting -->
      <section class="night-panel px-6 py-8 sm:px-10 sm:py-10">
        <app-sparkles [count]="12" />
        <div class="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p class="eyebrow !text-gold-300">{{ greeting() }}</p>
            <h1 class="mt-2 text-3xl font-extrabold sm:text-4xl">{{ auth.user()?.displayName }}, ready to spread some joy?</h1>
            @if (data(); as d) {
              <p class="mt-2 text-white/60">
                You're in {{ d.groups.length }} {{ d.groups.length === 1 ? 'group' : 'groups' }}
                @if (d.assignments.length) {
                  · {{ d.assignments.length }} secret {{ d.assignments.length === 1 ? 'match' : 'matches' }} waiting for a gift
                }
              </p>
            }
          </div>
          <div class="flex flex-wrap gap-2">
            <a routerLink="/groups/new" class="btn-primary">＋ New group</a>
            <a routerLink="/join" class="btn bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/15">Join with code</a>
          </div>
        </div>
      </section>

      @if (dashboard.isLoading() && !data()) {
        <app-loading label="Gathering your gifts…" />
      } @else if (dashboard.error()) {
        <div class="mt-8"><app-error-state message="Please refresh the page to try again." /></div>
      } @else if (data(); as d) {
        <div class="mt-8 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          <div class="space-y-8">
            <!-- Secret matches -->
            @if (d.assignments.length) {
              <section>
                <h2 class="text-xl font-bold">Your secret matches 🤫</h2>
                <div class="mt-4 grid gap-4 sm:grid-cols-2">
                  @for (a of d.assignments; track a.eventId) {
                    <a [routerLink]="a.revealed ? ['/events', a.eventId, 'recipient'] : ['/events', a.eventId, 'reveal']" class="card group block p-5 transition hover:-translate-y-0.5 hover:shadow-(--shadow-lift)">
                      <p class="text-xs font-semibold text-ink-500">{{ a.group.name }} · {{ a.eventName }}</p>
                      @if (a.revealed && a.recipient) {
                        <div class="mt-3 flex items-center gap-3">
                          <app-avatar [name]="a.recipient.displayName" [src]="a.recipient.avatarUrl" />
                          <div>
                            <p class="text-xs text-ink-500">You're gifting</p>
                            <p class="font-display text-lg font-bold">{{ a.recipient.displayName }}</p>
                          </div>
                        </div>
                        <p class="mt-3 text-xs text-ink-500">
                          {{ progressLabel(a.progress?.status) }} · exchange {{ relative(a.exchangeAt) }}
                        </p>
                      } @else {
                        <div class="mt-3 flex items-center gap-3">
                          <span class="grid size-10 animate-float place-items-center rounded-full bg-night-900 text-lg">🎁</span>
                          <p class="font-display text-lg font-bold">Your match is ready!</p>
                        </div>
                        <p class="mt-3 text-sm font-semibold text-ember-600 group-hover:underline">Tap to reveal →</p>
                      }
                    </a>
                  }
                </div>
              </section>
            }

            <!-- Upcoming events -->
            <section>
              <div class="flex items-center justify-between">
                <h2 class="text-xl font-bold">Gift exchanges</h2>
              </div>
              @if (d.upcomingEvents.length) {
                <ul class="mt-4 space-y-3">
                  @for (e of d.upcomingEvents; track e.id) {
                    <li>
                      <a [routerLink]="['/events', e.id]" class="card flex items-center gap-4 p-4 transition hover:shadow-(--shadow-lift)">
                        <div class="grid size-14 shrink-0 place-items-center rounded-2xl bg-cream-100 text-center">
                          <span class="text-[10px] font-bold text-ember-600 uppercase">{{ month(e) }}</span>
                          <span class="-mt-1 font-display text-xl font-extrabold">{{ day(e) }}</span>
                        </div>
                        <div class="min-w-0 flex-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <p class="truncate font-bold">{{ e.name }}</p>
                            <app-status-badge [status]="e.status" />
                          </div>
                          <p class="mt-0.5 truncate text-xs text-ink-500">
                            {{ e.groupName }} · {{ modeLabel[e.gameMode] }} · {{ formatBudget(e.budgetMinCents, e.budgetMaxCents, e.currency) }}
                          </p>
                          <p class="mt-1 text-xs font-medium" [class.text-mint-600]="e.isParticipant" [class.text-ink-500]="!e.isParticipant">
                            {{ nextStep(e) }}
                          </p>
                        </div>
                        <span class="text-ink-300" aria-hidden="true">›</span>
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <div class="mt-4">
                  <app-empty-state icon="🗓️" title="No gift exchanges yet" message="When a group admin publishes an event, it will appear here.">
                    @if (d.groups.length) {
                      <a [routerLink]="['/groups', d.groups[0]!.id]" class="btn-secondary">Open {{ d.groups[0]!.name }}</a>
                    }
                  </app-empty-state>
                </div>
              }
            </section>
          </div>

          <!-- Groups sidebar -->
          <aside>
            <div class="flex items-center justify-between">
              <h2 class="text-xl font-bold">Your groups</h2>
              <a routerLink="/groups" class="link text-sm">See all</a>
            </div>
            @if (d.groups.length) {
              <ul class="mt-4 space-y-2">
                @for (g of d.groups; track g.id) {
                  <li>
                    <a [routerLink]="['/groups', g.id]" class="flex items-center gap-3 rounded-2xl p-3 transition hover:bg-white hover:shadow-(--shadow-soft)">
                      <app-avatar [name]="g.name" />
                      <div class="min-w-0 flex-1">
                        <p class="truncate font-semibold">{{ g.name }}</p>
                        <p class="text-xs text-ink-500">
                          {{ g.memberCount }} members
                          @if (g.membershipStatus === 'PENDING') {
                            · <span class="font-semibold text-gold-500">awaiting approval</span>
                          }
                        </p>
                      </div>
                      @if (g.myRole === 'ADMIN') {
                        <span class="chip bg-night-100 text-night-700">Admin</span>
                      }
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <div class="mt-4">
                <app-empty-state icon="🏡" title="Start your first group" message="Create a group for your family or friends, or join one with an invite code.">
                  <a routerLink="/groups/new" class="btn-primary">Create a group</a>
                </app-empty-state>
              </div>
            }
          </aside>
        </div>
      }
    </div>
  `,
})
export class DashboardPage {
  protected readonly auth = inject(AuthStore);
  protected readonly dashboard = httpResource<Dashboard>(() => '/api/dashboard');
  protected readonly data = computed(() => this.dashboard.value());
  protected readonly modeLabel = GAME_MODE_LABEL;
  protected readonly formatBudget = formatBudget;
  protected readonly progressLabel = progressLabel;

  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });

  protected relative(iso: string) {
    return relativeTime(iso);
  }

  protected month(e: EventListItem) {
    return new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: e.timezone }).format(new Date(e.exchangeAt));
  }
  protected day(e: EventListItem) {
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', timeZone: e.timezone }).format(new Date(e.exchangeAt));
  }

  /** A one-line hint about what to do next for each event. */
  protected nextStep(e: EventListItem): string {
    switch (e.status) {
      case 'REGISTRATION_OPEN':
        return e.isParticipant
          ? `✓ You're in · registration closes ${relativeTime(e.registrationClosesAt)}`
          : `Join before ${formatInZone(e.registrationClosesAt, e.timezone, false)}`;
      case 'SCHEDULED':
        return e.isParticipant ? `✓ You're in · draw ${relativeTime(e.drawAt)}` : 'Registration closed';
      case 'REGISTRATION_CLOSED':
        return 'Waiting for the organiser to finalise participants';
      case 'DRAW_COMPLETED':
        return e.isParticipant ? `Draw done · exchange ${relativeTime(e.exchangeAt)}` : 'Draw completed';
      default:
        return '';
    }
  }

  protected trackAssignment(a: AssignmentSummary) {
    return a.eventId;
  }
}
