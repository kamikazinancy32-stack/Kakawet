/**
 * Create OR edit a gift-exchange event.
 *  • /groups/:groupId/events/new  → create (input `groupId`)
 *  • /events/:eventId/edit         → edit   (input `eventId`)
 *
 * Dates are entered as "wall-clock" times in the chosen time zone
 * ("2026-12-24T18:00" in Africa/Kigali). We send them as-is together with the
 * time zone, and the BACKEND converts them to UTC - one place, one set of rules.
 */
import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Api, errorMessage } from '../../core/api';
import { browserTimeZone, formatInZone, timeZones } from '../../core/format';
import type { EventDetail, GameMode, GroupDetail, KakawetEvent } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { FieldError, fromCents, toCents } from '../../shared/form-utils';
import { ErrorState, Loading } from '../../shared/ui';

/** Formats a Date as "YYYY-MM-DDTHH:mm" in the browser's local time (for sensible defaults). */
function localWall(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const daysFromNow = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return localWall(d);
};

@Component({
  selector: 'app-event-form',
  imports: [ReactiveFormsModule, RouterLink, FieldError, Loading, ErrorState],
  template: `
    <div class="page-narrow">
      @if (isEdit() && existing.isLoading()) {
        <app-loading label="Loading event…" />
      } @else if (isEdit() && existing.error()) {
        <app-error-state />
      } @else {
        <a [routerLink]="backLink()" class="text-sm font-semibold text-ink-500 hover:text-ink-900">← Back</a>
        <p class="eyebrow mt-4">{{ isEdit() ? 'Edit event' : (groupName() ?? 'New event') }}</p>
        <h1 class="mt-1 text-3xl font-extrabold sm:text-4xl">{{ isEdit() ? 'Fine-tune your exchange' : 'Plan a gift exchange' }}</h1>
        @if (!isEdit()) {
          <p class="mt-2 text-ink-500">
            Your event starts as a <strong>draft</strong> that only admins can see. Publish it when you're ready and members will be
            invited to join.
          </p>
        }

        <form [formGroup]="form" (ngSubmit)="submit()" class="mt-8 space-y-6" novalidate>
          <!-- Basics -->
          <section class="card-pad space-y-4">
            <h2 class="text-lg font-bold">The basics</h2>
            <div>
              <label class="label" for="name">Event name</label>
              <input id="name" class="input" formControlName="name" placeholder="Christmas Gift Exchange 2026" maxlength="100" />
              <app-field-error [control]="form.controls.name" label="Event name" />
            </div>
            <div>
              <label class="label" for="description">Description <span class="font-normal text-ink-500">(optional)</span></label>
              <textarea id="description" class="input min-h-24" formControlName="description" maxlength="1000" placeholder="Dinner at Grandma's, gifts after dessert 🍰"></textarea>
            </div>
          </section>

          <!-- Game mode -->
          <section class="card-pad">
            <h2 class="text-lg font-bold">Game mode</h2>
            @if (modeLocked()) {
              <p class="hint">The game mode can't change after the event is published.</p>
            }
            <div class="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Game mode">
              @for (mode of modes; track mode.value) {
                <button
                  type="button"
                  role="radio"
                  [attr.aria-checked]="gameMode() === mode.value"
                  [disabled]="modeLocked()"
                  (click)="form.controls.gameMode.setValue(mode.value)"
                  class="rounded-2xl p-4 text-left ring-2 transition disabled:cursor-not-allowed disabled:opacity-60"
                  [class]="gameMode() === mode.value ? 'bg-ember-50 ring-ember-500' : 'bg-white ring-ink-900/10 hover:ring-ink-900/25'"
                >
                  <span class="text-2xl" aria-hidden="true">{{ mode.emoji }}</span>
                  <span class="mt-1 block font-bold">{{ mode.label }}</span>
                  <span class="mt-1 block text-sm text-ink-500">{{ mode.description }}</span>
                </button>
              }
            </div>
          </section>

          <!-- Schedule -->
          <section class="card-pad space-y-4">
            <div>
              <h2 class="text-lg font-bold">Schedule</h2>
              <p class="hint">All times are in the event's time zone. The draw runs automatically at the time you choose.</p>
            </div>
            <div>
              <label class="label" for="timezone">Time zone</label>
              <select id="timezone" class="input" formControlName="timezone">
                @for (tz of zones; track tz) {
                  <option [value]="tz">{{ tz.replaceAll('_', ' ') }}</option>
                }
              </select>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="label" for="regOpen">Registration opens</label>
                <input id="regOpen" type="datetime-local" class="input" formControlName="registrationOpensAt" />
              </div>
              <div>
                <label class="label" for="regClose">Registration closes</label>
                <input id="regClose" type="datetime-local" class="input" formControlName="registrationClosesAt" />
              </div>
              <div>
                <label class="label" for="drawAt">Draw date &amp; time</label>
                <input id="drawAt" type="datetime-local" class="input" formControlName="drawAt" />
              </div>
              <div>
                <label class="label" for="exchangeAt">Gift exchange</label>
                <input id="exchangeAt" type="datetime-local" class="input" formControlName="exchangeAt" />
              </div>
              <div class="sm:col-span-2">
                <label class="label" for="wishlistDeadline">Wishlist deadline <span class="font-normal text-ink-500">(optional)</span></label>
                <input id="wishlistDeadline" type="datetime-local" class="input" formControlName="wishlistDeadline" />
                <p class="hint">Leave empty to allow wishlist edits until the exchange.</p>
              </div>
            </div>
            @if (drawLocked()) {
              <p class="hint">Registration and draw dates are locked because the draw already happened.</p>
            }

            <!-- Timeline preview -->
            <ol class="relative mt-2 space-y-3 border-l-2 border-dashed border-ink-900/10 pl-5" aria-label="Timeline preview">
              @for (step of timeline(); track step.label) {
                <li class="relative">
                  <span class="absolute -left-[29px] grid size-6 place-items-center rounded-full bg-white text-sm ring-2 ring-ink-900/10" aria-hidden="true">{{ step.emoji }}</span>
                  <p class="text-sm font-semibold">{{ step.label }}</p>
                  <p class="text-xs text-ink-500">{{ step.when || 'Not set' }}</p>
                </li>
              }
            </ol>
          </section>

          <!-- Budget & rules -->
          <section class="card-pad space-y-4">
            <h2 class="text-lg font-bold">Budget &amp; rules</h2>
            <div class="grid grid-cols-3 gap-3">
              <div>
                <label class="label" for="currency">Currency</label>
                <input id="currency" class="input uppercase" formControlName="currency" maxlength="3" placeholder="USD" />
              </div>
              <div>
                <label class="label" for="min">Min</label>
                <input id="min" type="number" min="0" step="0.01" class="input" formControlName="budgetMin" placeholder="10" />
              </div>
              <div>
                <label class="label" for="max">Max</label>
                <input id="max" type="number" min="0" step="0.01" class="input" formControlName="budgetMax" placeholder="30" />
              </div>
            </div>
            <app-field-error [control]="form.controls.currency" label="Currency" />

            <label class="flex items-start gap-3">
              <input type="checkbox" class="checkbox mt-0.5" formControlName="wishlistRequired" />
              <span><span class="text-sm font-semibold">Ask everyone for a wishlist</span><span class="block text-xs text-ink-500">Participants are reminded to add at least one idea.</span></span>
            </label>
            <label class="flex items-start gap-3">
              <input type="checkbox" class="checkbox mt-0.5" formControlName="autoEnrollMembers" />
              <span><span class="text-sm font-semibold">Add every group member automatically</span><span class="block text-xs text-ink-500">When published, all current members become participants. Otherwise members opt in.</span></span>
            </label>
          </section>

          @if (problem(); as p) {
            <div class="rounded-2xl bg-ember-50 px-4 py-3 text-sm font-medium text-ember-700 ring-1 ring-ember-600/20" role="alert">⚠️ {{ p }}</div>
          }

          <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <a [routerLink]="backLink()" class="btn-secondary">Cancel</a>
            <button type="submit" class="btn-primary" [disabled]="busy()">
              {{ busy() ? 'Saving…' : isEdit() ? 'Save changes' : 'Create draft event' }}
            </button>
          </div>
        </form>
      }
    </div>
  `,
})
export class EventForm {
  /** Present on the create route. */
  readonly groupId = input<string>();
  /** Present on the edit route. */
  readonly eventId = input<string>();

  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly zones = timeZones();
  protected readonly modes: Array<{ value: GameMode; label: string; emoji: string; description: string }> = [
    {
      value: 'SECRET_SANTA',
      label: 'Secret Santa',
      emoji: '🎅',
      description: 'Everyone secretly draws one person to gift. Needs an even number of participants.',
    },
    {
      value: 'WHITE_ELEPHANT',
      label: 'White Elephant',
      emoji: '🐘',
      description: 'Everyone brings a gift to a shared pile and takes turns unwrapping or stealing, in a random order.',
    },
  ];

  protected readonly isEdit = computed(() => Boolean(this.eventId()));
  protected readonly busy = signal(false);
  protected readonly serverError = signal<string | null>(null);

  // Load the event (edit) or the group (create, just for its name).
  protected readonly existing = httpResource<EventDetail>(() => (this.eventId() ? `/api/events/${this.eventId()}` : undefined));
  private readonly group = httpResource<{ group: GroupDetail }>(() => (this.groupId() ? `/api/groups/${this.groupId()}` : undefined));
  protected readonly groupName = computed(() => this.group.value()?.group.name ?? null);

  private readonly event = computed<KakawetEvent | null>(() => this.existing.value()?.event ?? null);
  protected readonly modeLocked = computed(() => this.isEdit() && this.event()?.status !== 'DRAFT');
  protected readonly drawLocked = computed(() => ['DRAW_COMPLETED', 'EXCHANGE_COMPLETED'].includes(this.event()?.status ?? ''));
  protected readonly backLink = computed(() => (this.eventId() ? `/events/${this.eventId()}` : `/groups/${this.groupId()}`));

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    description: [''],
    gameMode: ['SECRET_SANTA' as GameMode],
    timezone: [browserTimeZone()],
    registrationOpensAt: [localWall(new Date())],
    registrationClosesAt: [daysFromNow(7, 20)],
    drawAt: [daysFromNow(8, 18)],
    exchangeAt: [daysFromNow(14, 18)],
    wishlistDeadline: [''],
    currency: ['USD', [Validators.required, Validators.pattern(/^[A-Za-z]{3}$/)]],
    budgetMin: [''],
    budgetMax: [''],
    wishlistRequired: [false],
    autoEnrollMembers: [false],
  });

  // Form values as a signal, so the timeline preview & validation react to typing.
  private readonly values = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });
  protected readonly gameMode = computed(() => this.values().gameMode);

  protected readonly timeline = computed(() => {
    const v = this.values();
    const tz = v.timezone;
    // Wall time + zone → display. We fake a UTC ISO only for formatting labels.
    const show = (w?: string) => (w ? formatInZone(w + ':00Z', 'UTC', false) + ` · ${tz.replaceAll('_', ' ')}` : '');
    return [
      { emoji: '🚪', label: 'Registration opens', when: show(v.registrationOpensAt) },
      { emoji: '🔒', label: 'Registration closes', when: show(v.registrationClosesAt) },
      { emoji: '🎲', label: 'The draw (automatic)', when: show(v.drawAt) },
      { emoji: '🎁', label: 'Gift exchange', when: show(v.exchangeAt) },
    ];
  });

  /** Client-side checks mirroring the backend - for instant feedback only. */
  protected readonly clientProblem = computed(() => {
    const v = this.values();
    // "YYYY-MM-DDTHH:mm" strings compare correctly as text.
    if (!v.registrationOpensAt || !v.registrationClosesAt || !v.drawAt || !v.exchangeAt) return 'Please fill in all four dates.';
    if (!(v.registrationOpensAt < v.registrationClosesAt)) return 'Registration must open before it closes.';
    if (!(v.registrationClosesAt <= v.drawAt)) return 'The draw must happen after registration closes.';
    if (!(v.drawAt < v.exchangeAt)) return 'The gift exchange must happen after the draw.';
    if (v.wishlistDeadline && v.wishlistDeadline > v.exchangeAt) return 'The wishlist deadline must be before the gift exchange.';
    const min = toCents(v.budgetMin);
    const max = toCents(v.budgetMax);
    if ((min ?? 0) < 0 || (max ?? 0) < 0) return 'Budgets cannot be negative.';
    if (min != null && max != null && min > max) return 'The minimum budget cannot be greater than the maximum budget.';
    return null;
  });
  private readonly submitted = signal(false);
  protected readonly problem = computed(() => this.serverError() ?? (this.submitted() ? this.clientProblem() : null));

  constructor() {
    // Prefill the form once the event has loaded (edit mode).
    effect(() => {
      const e = this.event();
      if (!e) return;
      this.form.reset({
        name: e.name,
        description: e.description ?? '',
        gameMode: e.gameMode,
        timezone: e.timezone,
        registrationOpensAt: e.wallTimes.registrationOpensAt,
        registrationClosesAt: e.wallTimes.registrationClosesAt,
        drawAt: e.wallTimes.drawAt,
        exchangeAt: e.wallTimes.exchangeAt,
        wishlistDeadline: e.wallTimes.wishlistDeadline ?? '',
        currency: e.currency,
        budgetMin: fromCents(e.budgetMinCents),
        budgetMax: fromCents(e.budgetMaxCents),
        wishlistRequired: e.wishlistRequired,
        autoEnrollMembers: e.autoEnrollMembers,
      });
      // After the draw, registration/draw dates are read-only.
      const locked = ['DRAW_COMPLETED', 'EXCHANGE_COMPLETED'].includes(e.status);
      for (const c of [this.form.controls.registrationOpensAt, this.form.controls.registrationClosesAt, this.form.controls.drawAt]) {
        if (locked) c.disable();
        else c.enable();
      }
    });
  }

  async submit() {
    this.submitted.set(true);
    this.serverError.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.clientProblem()) return;

    const v = this.form.getRawValue();
    const body: Record<string, unknown> = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      timezone: v.timezone,
      exchangeAt: v.exchangeAt,
      wishlistDeadline: v.wishlistDeadline || null,
      currency: v.currency.toUpperCase(),
      budgetMinCents: toCents(v.budgetMin),
      budgetMaxCents: toCents(v.budgetMax),
      wishlistRequired: v.wishlistRequired,
      autoEnrollMembers: v.autoEnrollMembers,
    };
    if (!this.modeLocked()) body['gameMode'] = v.gameMode;
    if (!this.drawLocked()) {
      body['registrationOpensAt'] = v.registrationOpensAt;
      body['registrationClosesAt'] = v.registrationClosesAt;
      // Only send the draw time if it changed - re-sending an unchanged past time would be rejected.
      if (!this.isEdit() || v.drawAt !== this.event()?.wallTimes.drawAt) body['drawAt'] = v.drawAt;
    }

    this.busy.set(true);
    try {
      if (this.isEdit()) {
        await this.api.patch(`/events/${this.eventId()}`, body);
        this.ui.toast('Event updated');
        await this.router.navigate(['/events', this.eventId()]);
      } else {
        const res = await this.api.post<{ event: KakawetEvent }>(`/groups/${this.groupId()}/events`, body);
        this.ui.toast('Draft created - publish it when you are ready ✨');
        await this.router.navigate(['/events', res.event.id]);
      }
    } catch (err) {
      this.serverError.set(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
