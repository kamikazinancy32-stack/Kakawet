/**
 * Notifications inbox.
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { relativeTime } from '../../core/format';
import type { Notification } from '../../core/models';
import { NotificationsStore } from '../../core/notifications.store';
import { UiService } from '../../core/ui.service';
import { EmptyState, ErrorState, Loading } from '../../shared/ui';

const ICONS: Record<string, string> = {
  DRAW_COMPLETED: '🎁',
  DRAW_BLOCKED: '⚠️',
  DRAW_FAILED: '⚠️',
  EVENT_PUBLISHED: '🎄',
  EVENT_CANCELLED: '🚫',
  ADDED_TO_EVENT: '➕',
  MEMBER_JOINED: '👋',
  MEMBER_PENDING: '⏳',
  MEMBERSHIP_APPROVED: '🎉',
};

@Component({
  selector: 'app-notifications',
  imports: [EmptyState, ErrorState, Loading],
  template: `
    <div class="page-narrow">
      <div class="flex items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Inbox</p>
          <h1 class="mt-1 text-3xl font-bold">Notifications</h1>
        </div>
        @if (unread() > 0) {
          <button class="btn-secondary btn-sm" (click)="markAll()">Mark all read</button>
        }
      </div>

      <div class="mt-6">
        @if (list.isLoading() && !list.hasValue()) {
          <app-loading />
        } @else if (list.error()) {
          <app-error-state title="We couldn’t load notifications" message="Please try again in a moment." />
        } @else if (items().length === 0) {
          <app-empty-state icon="🔔" title="All quiet for now" message="We’ll let you know when a draw happens or someone joins your group." />
        } @else {
          <ul class="card divide-y divide-ink-900/5 overflow-hidden">
            @for (n of items(); track n.id) {
              <li>
                <button
                  class="flex w-full items-start gap-3 p-4 text-left transition hover:bg-cream-100 sm:px-5"
                  [class.bg-ember-50]="!n.readAt"
                  (click)="open(n)"
                >
                  <span class="grid size-10 shrink-0 place-items-center rounded-full bg-white text-lg ring-1 ring-ink-900/5" aria-hidden="true">{{ icon(n) }}</span>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center gap-2">
                      <span class="font-semibold" [class.font-bold]="!n.readAt">{{ n.title }}</span>
                      @if (!n.readAt) {
                        <span class="size-2 rounded-full bg-ember-500" aria-label="Unread"></span>
                      }
                    </span>
                    <span class="mt-0.5 block text-sm text-ink-500">{{ n.body }}</span>
                    <span class="mt-1 block text-xs text-ink-300">{{ ago(n.createdAt) }}</span>
                  </span>
                </button>
              </li>
            }
          </ul>
        }
      </div>
    </div>
  `,
})
export class Notifications {
  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  private readonly store = inject(NotificationsStore);

  protected readonly list = httpResource<{ items: Notification[]; unreadCount: number }>(() => '/api/notifications');
  protected readonly items = computed(() => this.list.value()?.items ?? []);
  protected readonly unread = computed(() => this.list.value()?.unreadCount ?? 0);

  protected icon(n: Notification) {
    return ICONS[n.type] ?? '✨';
  }
  protected ago(iso: string) {
    return relativeTime(iso);
  }

  async open(n: Notification) {
    try {
      if (!n.readAt) {
        await this.api.post(`/notifications/${n.id}/read`);
        void this.store.refresh();
        this.list.reload();
      }
      if (n.link) await this.router.navigateByUrl(n.link);
    } catch (err) {
      this.ui.error(errorMessage(err));
    }
  }

  async markAll() {
    try {
      await this.api.post('/notifications/read-all');
      this.list.reload();
      void this.store.refresh();
    } catch (err) {
      this.ui.error(errorMessage(err));
    }
  }
}
