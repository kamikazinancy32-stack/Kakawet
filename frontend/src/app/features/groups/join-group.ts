/**
 * Join page: /join/:token (from an invitation link) or /join (type a code).
 * Works signed-out so the person sees WHICH group invited them before registering.
 */
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { UiService } from '../../core/ui.service';
import { Loading, Logo, Sparkles } from '../../shared/ui';

interface Preview {
  group: { id: string; name: string; description: string | null; memberCount: number; requireApproval: boolean };
}

@Component({
  selector: 'app-join-group',
  imports: [RouterLink, FormsModule, Logo, Loading, Sparkles],
  template: `
    <div class="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-night-950 px-4 py-10">
      <app-sparkles [count]="18" />
      <a routerLink="/" class="relative mb-8" aria-label="Kakawet home"><app-logo [light]="true" /></a>

      <main class="relative w-full max-w-md animate-pop-in rounded-3xl bg-white p-6 shadow-(--shadow-lift) sm:p-8">
        @if (pendingApproval()) {
          <div class="text-center">
            <div class="text-5xl" aria-hidden="true">⏳</div>
            <h1 class="mt-3 text-2xl font-bold">Request sent!</h1>
            <p class="mt-2 text-sm text-ink-500">An administrator of <strong>{{ previewData()?.group?.name }}</strong> needs to approve you. We’ll notify you as soon as they do.</p>
            <a routerLink="/dashboard" class="btn-primary mt-6">Go to my dashboard</a>
          </div>
        } @else if (!lookup()) {
          <!-- No token in the URL: let the person type a code. -->
          <h1 class="text-2xl font-bold">Join a group</h1>
          <p class="mt-1 text-sm text-ink-500">Enter the invitation code you received, like <span class="font-mono">K7QM-X9P4</span>.</p>
          <form class="mt-6 space-y-3" (ngSubmit)="useCode()">
            <label class="label" for="code">Invitation code</label>
            <input
              id="code"
              name="code"
              class="input text-center font-display text-2xl tracking-[0.3em] uppercase"
              [(ngModel)]="codeInput"
              maxlength="20"
              autocomplete="off"
              placeholder="XXXX-XXXX"
            />
            <button type="submit" class="btn-primary w-full" [disabled]="codeInput.trim().length < 4">Find my group</button>
          </form>
        } @else if (preview.isLoading()) {
          <app-loading label="Checking your invitation…" />
        } @else if (preview.error()) {
          <div class="text-center">
            <div class="text-5xl" aria-hidden="true">🙈</div>
            <h1 class="mt-3 text-2xl font-bold">This invitation doesn’t work</h1>
            <p class="mt-2 text-sm text-ink-500">{{ previewError() }}</p>
            <button class="btn-secondary mt-6" (click)="resetCode()">Try another code</button>
          </div>
        } @else if (previewData(); as p) {
          <div class="text-center">
            <p class="eyebrow">You’re invited to</p>
            <h1 class="mt-2 text-3xl font-bold">{{ p.group.name }}</h1>
            @if (p.group.description) {
              <p class="mt-2 text-sm text-ink-500">{{ p.group.description }}</p>
            }
            <p class="mt-3 text-sm font-semibold text-ink-700">👥 {{ p.group.memberCount }} {{ p.group.memberCount === 1 ? 'member' : 'members' }} already inside</p>
            @if (p.group.requireApproval) {
              <p class="mt-2 text-xs text-ink-500">An admin will approve your request after you join.</p>
            }
          </div>

          @if (auth.isLoggedIn()) {
            <button class="btn-primary mt-8 w-full" (click)="join()" [disabled]="busy()">
              {{ busy() ? 'Joining…' : '🎁 Join as ' + auth.user()?.displayName }}
            </button>
          } @else {
            <div class="mt-8 space-y-2">
              <a routerLink="/register" [queryParams]="{ returnUrl: returnUrl() }" class="btn-primary w-full">Create an account to join</a>
              <a routerLink="/login" [queryParams]="{ returnUrl: returnUrl() }" class="btn-secondary w-full">I already have an account</a>
            </div>
          }
        }
      </main>
    </div>
  `,
})
export class JoinGroup {
  /** From /join/:token - undefined on /join. */
  readonly token = input<string>();

  protected readonly auth = inject(AuthStore);
  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected codeInput = '';
  private readonly code = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly pendingApproval = signal(false);

  /** Either the link token or the typed code. */
  protected readonly lookup = computed(() => {
    const t = this.token();
    if (t) return { token: t };
    const c = this.code();
    return c ? { code: c } : null;
  });

  protected readonly preview = httpResource<Preview>(() => {
    const l = this.lookup();
    if (!l) return undefined; // nothing to look up yet
    return l.token ? `/api/invitations/preview?token=${encodeURIComponent(l.token)}` : `/api/invitations/preview?code=${encodeURIComponent(l.code!)}`;
  });
  protected readonly previewData = computed(() => (this.preview.hasValue() ? this.preview.value() : null));

  protected readonly previewError = computed(() => {
    const err = this.preview.error();
    if (err instanceof HttpErrorResponse && err.status === 429) return 'Too many attempts. Please wait a few minutes.';
    return errorMessage(err, 'This invitation is invalid, expired or has been revoked. Ask the group admin for a new one.');
  });

  /** Where to come back after sign-in. A typed code is kept in the URL so the flow continues. */
  protected readonly returnUrl = computed(() => {
    const l = this.lookup();
    if (l?.token) return `/join/${l.token}`;
    return l?.code ? `/join?code=${encodeURIComponent(l.code)}` : '/join';
  });

  constructor() {
    // Support /join?code=XXXX (used when coming back from login).
    const initial = inject(ActivatedRoute).snapshot.queryParamMap.get('code');
    if (initial) this.code.set(initial);
  }

  useCode() {
    const c = this.codeInput.trim();
    if (c.length >= 4) this.code.set(c);
  }

  resetCode() {
    this.code.set(null);
    this.codeInput = '';
    if (this.token()) void this.router.navigateByUrl('/join');
  }

  async join() {
    const l = this.lookup();
    if (!l) return;
    this.busy.set(true);
    try {
      const res = await this.api.post<{ groupId: string; status: 'ACTIVE' | 'PENDING'; alreadyMember: boolean }>('/invitations/accept', l);
      if (res.status === 'PENDING') {
        this.pendingApproval.set(true);
        return;
      }
      this.ui.toast(res.alreadyMember ? 'You’re already a member - welcome back!' : `Welcome to ${this.previewData()?.group.name ?? 'the group'}! 🎉`);
      await this.router.navigate(['/groups', res.groupId]);
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
