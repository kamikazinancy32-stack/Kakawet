/**
 * Platform administration (Kakawet staff only - different from group admins).
 * By design there is no way to view assignments, wishlists or gift progress here.
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { UiService } from '../../core/ui.service';
import { ErrorState, Loading } from '../../shared/ui';

interface Stats {
  users: number;
  groups: number;
  events: number;
  drawsCompleted: number;
  failedJobs: number;
}
interface AdminUser {
  id: string;
  email: string | null;
  username: string | null;
  displayName: string;
  accountType: 'STANDARD' | 'MANAGED';
  platformRole: 'USER' | 'PLATFORM_ADMIN';
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
  _count: { memberships: number };
}
interface Paged {
  total: number;
  page: number;
  pageSize: number;
}
type UsersPage = Paged & { users: AdminUser[] };
type GroupsPage = Paged & {
  groups: Array<{ id: string; name: string; status: string; createdAt: string; _count: { members: number; events: number } }>;
};

@Component({
  selector: 'app-platform-admin',
  imports: [FormsModule, Loading, ErrorState],
  template: `
    <div class="page space-y-8">
      <div>
        <p class="eyebrow">Platform administration</p>
        <h1 class="mt-1 text-3xl font-bold">Kakawet control room</h1>
        <p class="mt-3 max-w-2xl rounded-2xl bg-night-100 p-4 text-sm text-night-700">
          🔐 Platform admins can manage accounts and see totals, but <strong>cannot see secret assignments, wishlists or gift progress</strong>.
          Those are only ever shown to the participant they belong to.
        </p>
      </div>

      <!-- Stats -->
      @if (stats.hasValue()) {
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
          @for (tile of tiles(); track tile.label) {
            <div class="card-pad !p-4">
              <p class="text-xs font-semibold text-ink-500">{{ tile.icon }} {{ tile.label }}</p>
              <p class="mt-1 font-display text-3xl font-bold" [class.text-ember-600]="tile.alert">{{ tile.value }}</p>
            </div>
          }
        </div>
      } @else if (stats.error()) {
        <app-error-state title="Couldn’t load stats" />
      } @else {
        <app-loading />
      }

      <!-- Users -->
      <section class="card overflow-hidden" aria-labelledby="users-heading">
        <div class="flex flex-col gap-3 border-b border-ink-900/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <h2 id="users-heading" class="text-xl font-bold">Users</h2>
          <form class="flex gap-2" (ngSubmit)="search()">
            <label class="sr-only" for="q">Search users</label>
            <input id="q" name="q" class="input !py-2" placeholder="Name, email or username" [(ngModel)]="query" />
            <button class="btn-secondary btn-sm" type="submit">Search</button>
          </form>
        </div>
        @if (users.isLoading() && !users.hasValue()) {
          <app-loading />
        } @else if (users.value(); as page) {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-cream-100 text-xs text-ink-500 uppercase">
                <tr>
                  <th class="px-4 py-3 sm:px-6">User</th>
                  <th class="px-4 py-3">Type</th>
                  <th class="px-4 py-3">Groups</th>
                  <th class="px-4 py-3">Joined</th>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody class="divide-y divide-ink-900/5">
                @for (u of page.users; track u.id) {
                  <tr>
                    <td class="px-4 py-3 sm:px-6">
                      <p class="font-semibold">{{ u.displayName }} @if (u.platformRole === 'PLATFORM_ADMIN') {<span title="Platform admin">🛡️</span>}</p>
                      <p class="text-xs text-ink-500">{{ u.email ?? '@' + u.username }}</p>
                    </td>
                    <td class="px-4 py-3">{{ u.accountType === 'MANAGED' ? 'Managed' : 'Standard' }}</td>
                    <td class="px-4 py-3">{{ u._count.memberships }}</td>
                    <td class="px-4 py-3 whitespace-nowrap">{{ date(u.createdAt) }}</td>
                    <td class="px-4 py-3">
                      <span class="chip" [class]="u.status === 'ACTIVE' ? 'bg-mint-100 text-mint-600' : 'bg-ember-100 text-ember-700'">{{ u.status === 'ACTIVE' ? 'Active' : 'Suspended' }}</span>
                    </td>
                    <td class="px-4 py-3 text-right">
                      @if (u.id !== auth.user()?.id) {
                        @if (u.status === 'ACTIVE') {
                          <button class="btn-danger btn-sm" (click)="setSuspended(u, true)" [disabled]="busy()">Suspend</button>
                        } @else {
                          <button class="btn-secondary btn-sm" (click)="setSuspended(u, false)" [disabled]="busy()">Reactivate</button>
                        }
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="px-6 py-8 text-center text-ink-500">No users match your search.</td></tr>
                }
              </tbody>
            </table>
          </div>
          <div class="flex items-center justify-between border-t border-ink-900/5 px-4 py-3 text-sm sm:px-6">
            <span class="text-ink-500">{{ page.total }} users · page {{ page.page }} of {{ pages(page) }}</span>
            <div class="flex gap-2">
              <button class="btn-secondary btn-sm" (click)="userPage.set(page.page - 1)" [disabled]="page.page <= 1">← Prev</button>
              <button class="btn-secondary btn-sm" (click)="userPage.set(page.page + 1)" [disabled]="page.page >= pages(page)">Next →</button>
            </div>
          </div>
        } @else {
          <app-error-state />
        }
      </section>

      <!-- Groups -->
      <section class="card overflow-hidden" aria-labelledby="groups-heading">
        <h2 id="groups-heading" class="border-b border-ink-900/5 p-4 text-xl font-bold sm:px-6">Groups</h2>
        @if (groups.value(); as page) {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="bg-cream-100 text-xs text-ink-500 uppercase">
                <tr>
                  <th class="px-4 py-3 sm:px-6">Name</th>
                  <th class="px-4 py-3">Members</th>
                  <th class="px-4 py-3">Events</th>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-ink-900/5">
                @for (g of page.groups; track g.id) {
                  <tr>
                    <td class="px-4 py-3 font-semibold sm:px-6">{{ g.name }}</td>
                    <td class="px-4 py-3">{{ g._count.members }}</td>
                    <td class="px-4 py-3">{{ g._count.events }}</td>
                    <td class="px-4 py-3">{{ g.status === 'ACTIVE' ? 'Active' : 'Archived' }}</td>
                    <td class="px-4 py-3 whitespace-nowrap">{{ date(g.createdAt) }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="px-6 py-8 text-center text-ink-500">No groups yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
          <div class="flex items-center justify-between border-t border-ink-900/5 px-4 py-3 text-sm sm:px-6">
            <span class="text-ink-500">{{ page.total }} groups · page {{ page.page }} of {{ pages(page) }}</span>
            <div class="flex gap-2">
              <button class="btn-secondary btn-sm" (click)="groupPage.set(page.page - 1)" [disabled]="page.page <= 1">← Prev</button>
              <button class="btn-secondary btn-sm" (click)="groupPage.set(page.page + 1)" [disabled]="page.page >= pages(page)">Next →</button>
            </div>
          </div>
        } @else if (groups.error()) {
          <app-error-state />
        } @else {
          <app-loading />
        }
      </section>
    </div>
  `,
})
export class PlatformAdmin {
  protected readonly auth = inject(AuthStore);
  private readonly api = inject(Api);
  private readonly ui = inject(UiService);

  protected query = '';
  private readonly appliedQuery = signal('');
  protected readonly userPage = signal(1);
  protected readonly groupPage = signal(1);
  protected readonly busy = signal(false);

  protected readonly stats = httpResource<Stats>(() => '/api/admin/stats');
  // Reading userPage()/appliedQuery() inside the URL function makes the resource refetch when they change.
  protected readonly users = httpResource<UsersPage>(() => {
    const params = new URLSearchParams({ page: String(this.userPage()) });
    if (this.appliedQuery()) params.set('q', this.appliedQuery());
    return `/api/admin/users?${params}`;
  });
  protected readonly groups = httpResource<GroupsPage>(() => `/api/admin/groups?page=${this.groupPage()}`);

  protected readonly tiles = computed(() => {
    const s = this.stats.value();
    if (!s) return [];
    return [
      { icon: '👤', label: 'Users', value: s.users, alert: false },
      { icon: '👨‍👩‍👧', label: 'Groups', value: s.groups, alert: false },
      { icon: '🎄', label: 'Events', value: s.events, alert: false },
      { icon: '🎁', label: 'Draws done', value: s.drawsCompleted, alert: false },
      { icon: '⚠️', label: 'Failed draw jobs', value: s.failedJobs, alert: s.failedJobs > 0 },
    ];
  });

  protected pages(p: { total: number; pageSize: number }) {
    return Math.max(1, Math.ceil(p.total / p.pageSize));
  }
  protected date(iso: string) {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  search() {
    this.userPage.set(1);
    this.appliedQuery.set(this.query.trim());
  }

  async setSuspended(u: AdminUser, suspend: boolean) {
    if (suspend) {
      const ok = await this.ui.confirm({
        title: `Suspend ${u.displayName}?`,
        message: 'They will be signed out everywhere and cannot sign in until reactivated.',
        confirmLabel: 'Suspend',
        danger: true,
      });
      if (!ok) return;
    }
    this.busy.set(true);
    try {
      await this.api.post(`/admin/users/${u.id}/${suspend ? 'suspend' : 'unsuspend'}`);
      this.ui.toast(suspend ? `${u.displayName} suspended` : `${u.displayName} reactivated`);
      this.users.reload();
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
