/**
 * My wishlist for one event: add, edit, delete and reorder gift ideas.
 * Only I can edit it; only the person who draws me can read it.
 */
import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../core/api';
import { formatBudget, formatInZone, formatMoney } from '../../core/format';
import type { MyWishlist, WishlistItem } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { FieldError, fromCents, orNull, toCents } from '../../shared/form-utils';
import { EmptyState, ErrorState, Loading } from '../../shared/ui';

interface UploadSignature {
  cloudName: string;
  apiKey: string;
  folder: string;
  timestamp: number;
  signature: string;
  uploadUrl: string;
}

const URL_PATTERN = /^https?:\/\/\S+$/i;

@Component({
  selector: 'app-wishlist',
  imports: [ReactiveFormsModule, RouterLink, FieldError, EmptyState, ErrorState, Loading],
  template: `
    <div class="page-narrow">
      <a [routerLink]="['/events', eventId()]" class="text-sm font-semibold text-ink-500 hover:text-ink-900">← Back to event</a>

      @if (wishlist.isLoading() && !wishlist.hasValue()) {
        <app-loading label="Loading your wishlist…" />
      } @else if (wishlist.error() || !wishlist.hasValue()) {
        <app-error-state title="We couldn't open your wishlist" message="You need to join this event before creating a wishlist." />
      } @else {
        @let w = wishlist.value()!;
        <header class="mt-4">
          <p class="eyebrow">{{ w.eventName }}</p>
          <h1 class="mt-1 text-3xl font-extrabold sm:text-4xl">My wishlist</h1>
          <p class="mt-2 text-ink-500">
            Give your secret gifter a few ideas. Budget: <strong class="text-ink-900">{{ budget() }}</strong>.
          </p>
          @if (w.editable) {
            <p class="hint">You can edit it until {{ fmt(w.locksAt, w.timezone) }}.</p>
          } @else {
            <p class="mt-3 rounded-xl bg-ink-900/5 px-3 py-2 text-sm font-medium">🔒 Wishlists locked on {{ fmt(w.locksAt, w.timezone) }}. It's read-only now.</p>
          }
        </header>

        @if (w.editable && editingId() === null) {
          <button class="btn-primary mt-6 w-full sm:w-auto" (click)="startAdd()">＋ Add a gift idea</button>
        }

        <!-- Add / edit form -->
        @if (editingId() !== null) {
          <form [formGroup]="form" (ngSubmit)="save()" class="card-pad mt-6 animate-fade-up space-y-4" novalidate>
            <h2 class="text-lg font-bold">{{ editingId() === 'new' ? 'New gift idea' : 'Edit gift idea' }}</h2>
            <div>
              <label class="label" for="iname">What would you like?</label>
              <input id="iname" class="input" formControlName="name" maxlength="120" placeholder="A cosy reading lamp" />
              <app-field-error [control]="form.controls.name" label="Item name" />
            </div>
            <div>
              <label class="label" for="idesc">Details <span class="font-normal text-ink-500">(optional)</span></label>
              <textarea id="idesc" class="input min-h-20" formControlName="description" maxlength="1000" placeholder="Colour, size, anything that helps"></textarea>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="label" for="iprice">Approx. price ({{ w.currency }})</label>
                <input id="iprice" type="number" min="0" step="0.01" class="input" formControlName="price" placeholder="25" />
                <app-field-error [control]="form.controls.price" label="Price" />
              </div>
              <div>
                <label class="label" for="iurl">Product link</label>
                <input id="iurl" type="url" class="input" formControlName="url" placeholder="https://…" />
                <app-field-error [control]="form.controls.url" label="Product link" />
              </div>
            </div>
            <div>
              <label class="label" for="iimg">Image</label>
              <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input id="iimg" type="url" class="input" formControlName="imageUrl" placeholder="https://… (image link)" />
                @if (uploads.value()?.enabled) {
                  <label class="btn-secondary btn-sm shrink-0 cursor-pointer">
                    {{ uploading() ? 'Uploading…' : '📷 Upload' }}
                    <input type="file" accept="image/*" class="sr-only" (change)="upload($event)" [disabled]="uploading()" />
                  </label>
                }
              </div>
              <app-field-error [control]="form.controls.imageUrl" label="Image link" />
              @if (form.controls.imageUrl.value && form.controls.imageUrl.valid) {
                <img [src]="form.controls.imageUrl.value" alt="Preview" class="mt-3 h-28 w-28 rounded-xl object-cover ring-1 ring-ink-900/10" />
              }
            </div>
            <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" class="btn-secondary" (click)="editingId.set(null)">Cancel</button>
              <button type="submit" class="btn-primary" [disabled]="busy() || uploading()">{{ busy() ? 'Saving…' : 'Save idea' }}</button>
            </div>
          </form>
        }

        <!-- Items -->
        <div class="mt-6 space-y-3">
          @for (item of w.items; track item.id; let first = $first; let last = $last) {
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
                    <span class="chip shrink-0 bg-gold-100 text-ink-900">{{ money(item.priceCents, w.currency) }}</span>
                  }
                </div>
                @if (item.description) {
                  <p class="mt-1 text-sm whitespace-pre-line text-ink-500">{{ item.description }}</p>
                }
                <div class="mt-2 flex flex-wrap items-center gap-1">
                  @if (item.url) {
                    <a [href]="item.url" target="_blank" rel="noopener noreferrer" class="link text-sm">View product ↗</a>
                  }
                  @if (w.editable) {
                    <span class="ml-auto flex gap-1">
                      <button class="btn-ghost btn-sm" [disabled]="first || busy()" (click)="move(item, -1)" [attr.aria-label]="'Move ' + item.name + ' up'">↑</button>
                      <button class="btn-ghost btn-sm" [disabled]="last || busy()" (click)="move(item, 1)" [attr.aria-label]="'Move ' + item.name + ' down'">↓</button>
                      <button class="btn-ghost btn-sm" (click)="startEdit(item)">Edit</button>
                      <button class="btn-ghost btn-sm text-ember-700" [disabled]="busy()" (click)="remove(item)">Delete</button>
                    </span>
                  }
                </div>
              </div>
            </article>
          } @empty {
            @if (editingId() === null) {
              <app-empty-state icon="📝" title="Your wishlist is empty" message="Add a few ideas - big or small - so your gifter isn't left guessing.">
                @if (w.editable) {
                  <button class="btn-primary" (click)="startAdd()">Add your first idea</button>
                }
              </app-empty-state>
            }
          }
        </div>
      }
    </div>
  `,
})
export class WishlistPage {
  readonly eventId = input.required<string>();

  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);
  private readonly ui = inject(UiService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly wishlist = httpResource<MyWishlist>(() => `/api/events/${this.eventId()}/wishlist`);
  protected readonly uploads = httpResource<{ enabled: boolean }>(() => '/api/uploads/config');

  protected readonly busy = signal(false);
  protected readonly uploading = signal(false);
  /** null = not editing, 'new' = adding, otherwise the id of the item being edited. */
  protected readonly editingId = signal<string | null>(null);

  protected readonly budget = computed(() => {
    const w = this.wishlist.value();
    return w ? formatBudget(w.budgetMinCents, w.budgetMaxCents, w.currency) : '';
  });

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    description: [''],
    price: ['', [Validators.min(0)]],
    url: ['', [Validators.pattern(URL_PATTERN)]],
    imageUrl: ['', [Validators.pattern(URL_PATTERN)]],
  });

  protected fmt(iso: string, tz: string) {
    return formatInZone(iso, tz);
  }
  protected money(cents: number, currency: string) {
    return formatMoney(cents, currency);
  }

  startAdd() {
    this.form.reset();
    this.editingId.set('new');
  }

  startEdit(item: WishlistItem) {
    this.form.reset({
      name: item.name,
      description: item.description ?? '',
      price: fromCents(item.priceCents),
      url: item.url ?? '',
      imageUrl: item.imageUrl ?? '',
    });
    this.editingId.set(item.id);
  }

  async save() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const body = {
      name: v.name.trim(),
      description: orNull(v.description),
      priceCents: toCents(v.price),
      url: orNull(v.url),
      imageUrl: orNull(v.imageUrl),
    };
    const id = this.editingId();
    this.busy.set(true);
    try {
      if (id === 'new') await this.api.post(`/events/${this.eventId()}/wishlist/items`, body);
      else await this.api.patch(`/events/${this.eventId()}/wishlist/items/${id}`, body);
      this.ui.toast(id === 'new' ? 'Added to your wishlist ✨' : 'Gift idea updated');
      this.editingId.set(null);
      this.wishlist.reload();
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  async remove(item: WishlistItem) {
    const ok = await this.ui.confirm({ title: 'Delete this idea?', message: `“${item.name}” will be removed from your wishlist.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.api.delete(`/events/${this.eventId()}/wishlist/items/${item.id}`);
      this.ui.toast('Gift idea deleted');
      this.wishlist.reload();
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Moves an item up (-1) or down (+1) and saves the new order. */
  async move(item: WishlistItem, direction: -1 | 1) {
    const items = [...(this.wishlist.value()?.items ?? [])];
    const from = items.findIndex((i) => i.id === item.id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= items.length) return;
    [items[from], items[to]] = [items[to]!, items[from]!];
    this.busy.set(true);
    try {
      const updated = await this.api.put<MyWishlist>(`/events/${this.eventId()}/wishlist/order`, { itemIds: items.map((i) => i.id) });
      this.wishlist.set(updated); // show the server's order immediately
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Optional Cloudinary upload: our server signs the request (it holds the secret),
   * then the browser sends the file straight to Cloudinary.
   */
  async upload(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      this.ui.error('Please choose an image smaller than 5 MB.');
      return;
    }
    this.uploading.set(true);
    try {
      const sig = await this.api.post<UploadSignature>('/uploads/signature');
      const data = new FormData();
      data.append('file', file);
      data.append('api_key', sig.apiKey);
      data.append('timestamp', String(sig.timestamp));
      data.append('folder', sig.folder);
      data.append('signature', sig.signature);
      const res = await firstValueFrom(this.http.post<{ secure_url: string }>(sig.uploadUrl, data));
      this.form.controls.imageUrl.setValue(res.secure_url);
      this.ui.toast('Image uploaded');
    } catch (err) {
      this.ui.error(errorMessage(err, 'The image could not be uploaded.'));
    } finally {
      this.uploading.set(false);
      (event.target as HTMLInputElement).value = '';
    }
  }
}
