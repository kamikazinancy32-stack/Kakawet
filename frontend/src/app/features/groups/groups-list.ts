/**
 * "My groups": every group the signed-in user belongs to.
 */
import { httpResource } from '@angular/common/http';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { GroupSummary } from '../../core/models';
import { EmptyState, ErrorState, Loading } from '../../shared/ui';

@Component({
  selector: 'app-groups-list',
  imports: [RouterLink, Loading, EmptyState, ErrorState],
  template: `
    <div class="page">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="eyebrow">Your circles</p>
          <h1 class="mt-1 text-3xl font-bold sm:text-4xl">Groups</h1>
          <p class="mt-1 text-sm text-ink-500">Families, friends and teams you exchange gifts with.</p>
        </div>
        <div class="flex gap-2">
          <a routerLink="/join" class="btn-secondary">🔑 Join with a code</a>
          <a routerLink="/groups/new" class="btn-primary">＋ New group</a>
        </div>
      </div>

      <div class="mt-8">
        @if (groups.isLoading() && !groups.hasValue()) {
          <app-loading label="Gathering your groups…" />
        } @else if (groups.error()) {
          <app-error-state title="We couldn’t load your groups" message="Please refresh the page to try again.">
            <button class="btn-secondary mt-4" (click)="groups.reload()">Try again</button>
          </app-error-state>
        } @else if ((groups.value()?.groups ?? []).length === 0) {
          <app-empty-state icon="👨‍👩‍👧‍👦" title="No groups yet" message="Create a group for your family or friends, or join one with an invitation code.">
            <div class="flex flex-wrap justify-center gap-2">
              <a routerLink="/groups/new" class="btn-primary">Create a group</a>
              <a routerLink="/join" class="btn-secondary">Join with a code</a>
            </div>
          </app-empty-state>
        } @else {
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            @for (g of groups.value()!.groups; track g.id) {
              @if (g.membershipStatus === 'PENDING') {
                <!-- Pending members can't open the group yet: the server would answer 404. -->
                <div class="card-pad animate-fade-up opacity-80">
                  <div class="flex items-start justify-between gap-2">
                    <h2 class="text-lg font-bold">{{ g.name }}</h2>
                    <span class="chip bg-gold-100 text-gold-500">⏳ Pending</span>
                  </div>
                  <p class="mt-2 text-sm text-ink-500">Waiting for an administrator to approve your request.</p>
                </div>
              } @else {
                <a
                  [routerLink]="['/groups', g.id]"
                  class="card-pad group block animate-fade-up transition hover:-translate-y-0.5 hover:shadow-(--shadow-lift)"
                  [class.opacity-70]="g.status === 'ARCHIVED'"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="grid size-12 place-items-center rounded-2xl bg-night-900 text-2xl" aria-hidden="true">{{ emoji(g) }}</div>
                    <div class="flex flex-wrap justify-end gap-1">
                      @if (g.myRole === 'ADMIN') {
                        <span class="chip bg-ember-100 text-ember-700">★ Admin</span>
                      } @else {
                        <span class="chip bg-night-100 text-night-700">Member</span>
                      }
                      @if (g.status === 'ARCHIVED') {
                        <span class="chip bg-ink-900/5 text-ink-500">Archived</span>
                      }
                    </div>
                  </div>
                  <h2 class="mt-4 text-lg font-bold group-hover:text-ember-600">{{ g.name }}</h2>
                  @if (g.description) {
                    <p class="mt-1 line-clamp-2 text-sm text-ink-500">{{ g.description }}</p>
                  }
                  <div class="mt-4 flex gap-4 text-xs font-semibold text-ink-500">
                    <span>👥 {{ g.memberCount }} {{ g.memberCount === 1 ? 'member' : 'members' }}</span>
                    <span>🎁 {{ g.activeEventCount }} active {{ g.activeEventCount === 1 ? 'event' : 'events' }}</span>
                  </div>
                </a>
              }
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class GroupsList {
  // httpResource fetches when the component is created and exposes signals for the result.
  protected readonly groups = httpResource<{ groups: GroupSummary[] }>(() => '/api/groups');

  private readonly emojis = ['🎄', '🎁', '🎉', '🌟', '🍰', '🎈', '🧸', '🎀'];
  protected emoji(g: GroupSummary) {
    let h = 0;
    for (const ch of g.id) h = (h + ch.charCodeAt(0)) % 997;
    return this.emojis[h % this.emojis.length];
  }
}
