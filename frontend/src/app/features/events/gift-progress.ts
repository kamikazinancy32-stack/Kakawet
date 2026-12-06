/**
 * "My gifts": every person I'm gifting, across all my groups, with my private
 * preparation progress. Data: GET /api/me/assignments (only MY assignments).
 */
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatBudget, formatInZone, progressIndex, PROGRESS_STEPS } from '../../core/format';
import type { AssignmentSummary } from '../../core/models';
import { GiftStepper } from '../../shared/gift-stepper';
import { Avatar, EmptyState, ErrorState, Loading } from '../../shared/ui';

@Component({
  selector: 'app-gift-progress',
  imports: [RouterLink, Avatar, EmptyState, ErrorState, Loading, GiftStepper],
  template: `
    <div class="page-narrow">
      <p class="eyebrow">Private</p>
      <h1 class="mt-1 text-3xl font-extrabold sm:text-4xl">My gifts</h1>
      <p class="mt-2 text-ink-500">🔒 Only you can see this. Track each gift from idea to wrapped.</p>

      @if (data.isLoading() && !data.hasValue()) {
        <app-loading />
      } @else if (data.error()) {
        <app-error-state title="We couldn't load your gifts" message="Please refresh the page to try again." />
      } @else {
        @if (summary(); as s) {
          @if (s.total > 0) {
            <div class="mt-6 flex items-center gap-4 rounded-2xl bg-night-900 p-4 text-white">
              <span class="text-3xl" aria-hidden="true">🎁</span>
              <p class="text-sm"><strong class="text-lg">{{ s.ready }} of {{ s.total }}</strong> gifts wrapped &amp; ready</p>
            </div>
          }
        }

        <div class="mt-6 space-y-4">
          @for (a of assignments(); track a.eventId) {
            <article class="card-pad">
              <div class="flex flex-wrap items-start gap-3">
                <div class="min-w-0 flex-1">
                  <a [routerLink]="['/events', a.eventId]" class="font-display text-xl font-bold hover:underline">{{ a.eventName }}</a>
                  <p class="text-sm text-ink-500">{{ a.group.name }} · {{ fmt(a.exchangeAt, a.timezone) }}</p>
                </div>
                @if (a.eventStatus === 'EXCHANGE_COMPLETED') {
                  <span class="chip bg-ink-900/5 text-ink-500">Exchange done</span>
                }
              </div>

              <div class="mt-4 flex items-center gap-3 rounded-2xl bg-cream-100 p-3">
                @if (a.recipient) {
                  <app-avatar [name]="a.recipient.displayName" [src]="a.recipient.avatarUrl" />
                  <div class="flex-1">
                    <p class="text-xs font-bold tracking-wider text-ink-500 uppercase">You're gifting</p>
                    <p class="font-bold">{{ a.recipient.displayName }}</p>
                  </div>
                  <a [routerLink]="['/events', a.eventId, 'recipient']" class="btn-secondary btn-sm">Wishlist</a>
                } @else {
                  <span class="grid size-10 place-items-center rounded-full bg-night-900 text-lg" aria-hidden="true">❓</span>
                  <p class="flex-1 text-sm font-semibold">Your recipient is still wrapped up</p>
                  <a [routerLink]="['/events', a.eventId, 'reveal']" class="btn-primary btn-sm">Reveal to see</a>
              }
              </div>

              <p class="mt-3 text-xs text-ink-500">
                💰 {{ budgetOf(a) }}
                @if (a.picked) {
                  · 🎁 Someone's gifting you too
                }
              </p>

              <div class="mt-4">
                <app-gift-stepper [eventId]="a.eventId" [progress]="a.progress" (saved)="data.reload()" />
              </div>
            </article>
          } @empty {
            <app-empty-state
              class="block"
              icon="🎄"
              title="No gifts to prepare yet"
              message="Once a Secret Santa draw you're part of has happened, your recipients will appear here."
            >
              <a routerLink="/groups" class="btn-secondary">Go to my groups</a>
            </app-empty-state>
          }
        </div>
      }
    </div>
  `,
})
export class GiftProgressPage {
  protected readonly data = httpResource<{ assignments: AssignmentSummary[] }>(() => '/api/me/assignments');
  protected readonly assignments = computed(() => this.data.value()?.assignments ?? []);
  protected readonly summary = computed(() => {
    const list = this.assignments().filter((a) => a.assigned);
    const last = PROGRESS_STEPS.length - 1;
    return { total: list.length, ready: list.filter((a) => progressIndex(a.progress?.status) === last).length };
  });

  protected fmt(iso: string, tz: string) {
    return formatInZone(iso, tz);
  }
  protected budgetOf(a: AssignmentSummary) {
    return formatBudget(a.budgetMinCents, a.budgetMaxCents, a.currency);
  }
}
