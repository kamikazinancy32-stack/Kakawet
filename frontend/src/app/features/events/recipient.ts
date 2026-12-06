/**
 * The person I'm gifting: their wishlist (read-only) and my private progress.
 * The API only returns this for MY assignment - nobody else's.
 */
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatBudget, formatInZone, formatMoney } from '../../core/format';
import type { MyAssignment, RecipientWishlist } from '../../core/models';
import { GiftStepper } from '../../shared/gift-stepper';
import { Avatar, Countdown, EmptyState, ErrorState, Loading } from '../../shared/ui';

@Component({
  selector: 'app-recipient',
  imports: [RouterLink, Avatar, Countdown, EmptyState, ErrorState, Loading, GiftStepper],
  template: `
    <div class="page-narrow">
      <a [routerLink]="['/events', eventId()]" class="text-sm font-semibold text-ink-500 hover:text-ink-900">← Back to event</a>

      @if (wishlist.isLoading() && !wishlist.hasValue()) {
        <app-loading label="Peeking at their wishlist…" />
      } @else if (errorCode(); as code) {
        @if (code === 'NOT_DRAWN_YET') {
          <app-empty-state class="mt-6 block" icon="⏳" title="The draw hasn't happened yet" message="Once it does, your recipient and their wishlist will appear here.">
            <a [routerLink]="['/events', eventId()]" class="btn-secondary">Back to event</a>
          </app-empty-state>
        } @else {
          <app-error-state
            title="Nothing to see here"
            message="Only participants with an assignment can see their recipient's wishlist."
          />
        }
      } @else if (wishlist.hasValue() && mine.hasValue()) {
        @let w = wishlist.value()!;
        @let a = mine.value()!;

        <header class="night-panel mt-4 p-6 sm:p-8">
          <div class="flex items-center gap-4">
            <app-avatar [name]="w.recipient.displayName" [src]="w.recipient.avatarUrl" size="lg" />
            <div>
              <p class="text-xs font-bold tracking-[0.14em] text-gold-300 uppercase">You're gifting</p>
              <h1 class="text-3xl font-extrabold">{{ w.recipient.displayName }}</h1>
            </div>
          </div>
          <div class="mt-5 flex flex-wrap gap-2 text-sm">
            <span class="chip bg-white/10 text-white">💰 {{ budget() }}</span>
            <span class="chip bg-white/10 text-white">📅 {{ fmt(a.exchangeAt, a.timezone) }}</span>
          </div>
          @if (a.eventStatus === 'DRAW_COMPLETED') {
            <div class="mt-6">
              <p class="mb-2 text-xs font-bold tracking-[0.14em] text-white/60 uppercase">Exchange in</p>
              <app-countdown [target]="a.exchangeAt" />
            </div>
          }
        </header>

        <section class="card-pad mt-6">
          <h2 class="text-lg font-bold">Your gift preparation</h2>
          <div class="mt-4">
            <app-gift-stepper [eventId]="eventId()" [progress]="a.progress" />
          </div>
        </section>

        <section class="mt-8">
          <h2 class="text-xl font-bold">{{ w.recipient.displayName }}'s wishlist</h2>
          <div class="mt-4 space-y-3">
            @for (item of w.items; track item.id) {
              <article class="card flex gap-4 p-4">
                @if (item.imageUrl) {
                  <img [src]="item.imageUrl" [alt]="item.name" class="size-20 shrink-0 rounded-xl object-cover sm:size-24" loading="lazy" />
                } @else {
                  <div class="grid size-20 shrink-0 place-items-center rounded-xl bg-cream-100 text-3xl sm:size-24" aria-hidden="true">🎁</div>
                }
                <div class="min-w-0 flex-1">
                  <div class="flex items-start gap-2">
                    <h3 class="flex-1 font-bold break-words">{{ item.name }}</h3>
                    @if (item.priceCents != null) {
                      <span class="chip shrink-0 bg-gold-100 text-ink-900">{{ money(item.priceCents, a.currency) }}</span>
                    }
                  </div>
                  @if (item.description) {
                    <p class="mt-1 text-sm whitespace-pre-line text-ink-500">{{ item.description }}</p>
                  }
                  @if (item.url) {
                    <a [href]="item.url" target="_blank" rel="noopener noreferrer" class="link mt-2 inline-block text-sm">View product ↗</a>
                  }
                </div>
              </article>
            } @empty {
              <app-empty-state
                icon="🤔"
                title="No wishlist yet"
                message="{{ w.recipient.displayName }} hasn't added any ideas yet. Check back later - or trust your instincts!"
              />
            }
          </div>
        </section>
        <p class="mt-6 text-center text-xs text-ink-500">🤫 This page is private to you.</p>
      }
    </div>
  `,
})
export class RecipientPage {
  readonly eventId = input.required<string>();

  protected readonly wishlist = httpResource<RecipientWishlist>(() => `/api/events/${this.eventId()}/my-assignment/wishlist`);
  protected readonly mine = httpResource<MyAssignment>(() => `/api/events/${this.eventId()}/my-assignment`);

  /** The API error code (e.g. NOT_DRAWN_YET, FORBIDDEN) if loading failed. */
  protected readonly errorCode = computed(() => {
    const err = this.wishlist.error() ?? this.mine.error();
    if (!err) return null;
    const http = (err as { cause?: unknown }).cause ?? err;
    return http instanceof HttpErrorResponse ? (http.error?.error?.code ?? 'ERROR') : 'ERROR';
  });

  protected readonly budget = computed(() => {
    const a = this.mine.value();
    return a ? formatBudget(a.budgetMinCents, a.budgetMaxCents, a.currency) : '';
  });

  protected fmt(iso: string, tz: string) {
    return formatInZone(iso, tz);
  }
  protected money(cents: number, currency: string) {
    return formatMoney(cents, currency);
  }
}
