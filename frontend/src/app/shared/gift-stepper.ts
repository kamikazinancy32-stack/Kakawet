/**
 * Private gift-progress tracker (used on the recipient page and "My gifts").
 * Shows the 5 preparation steps; clicking a step saves it via the API.
 * Only the giver ever sees this - the backend only exposes it to them.
 */
import { Component, computed, inject, input, output, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { PROGRESS_STEPS, progressIndex } from '../core/format';
import type { GiftProgress, GiftProgressStatus } from '../core/models';
import { UiService } from '../core/ui.service';

@Component({
  selector: 'app-gift-stepper',
  imports: [FormsModule],
  template: `
    <div>
      <ol class="grid grid-cols-5 gap-1.5" aria-label="Gift preparation progress">
        @for (step of steps; track step.value; let i = $index) {
          <li>
            <button
              type="button"
              class="group flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2 text-center transition hover:bg-cream-100 disabled:cursor-wait"
              [disabled]="busy()"
              [attr.aria-current]="i === current() ? 'step' : null"
              (click)="save(step.value)"
            >
              <span
                class="grid size-10 place-items-center rounded-full text-lg transition"
                [class]="i <= current() ? 'bg-ember-500 shadow-[0_4px_12px_-4px_rgb(239_99_85/0.8)]' : 'bg-ink-900/5 grayscale'"
                aria-hidden="true"
                >{{ step.emoji }}</span
              >
              <span class="text-[10px] leading-tight font-semibold sm:text-xs" [class]="i <= current() ? 'text-ink-900' : 'text-ink-500'">
                {{ step.label }}
              </span>
            </button>
          </li>
        }
      </ol>
      <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-900/5" aria-hidden="true">
        <div class="h-full rounded-full bg-gradient-to-r from-ember-500 to-gold-400 transition-all duration-500" [style.width.%]="(current() / (steps.length - 1)) * 100"></div>
      </div>

      @if (showNote()) {
        <label class="label mt-4" [for]="'note-' + eventId()">Private note</label>
        <div class="flex flex-col gap-2 sm:flex-row">
          <input
            [id]="'note-' + eventId()"
            class="input"
            maxlength="1000"
            placeholder="e.g. Ordered the blue scarf, arrives Friday"
            [(ngModel)]="note"
          />
          <button type="button" class="btn-secondary shrink-0" [disabled]="busy() || note() === (progress()?.note ?? '')" (click)="save(status())">
            Save note
          </button>
        </div>
      }
      <p class="hint">🔒 Only you can see your progress and notes.</p>
    </div>
  `,
})
export class GiftStepper {
  readonly eventId = input.required<string>();
  readonly progress = input<GiftProgress | null>(null);
  readonly showNote = input(true);
  readonly saved = output<GiftProgress>();

  private readonly api = inject(Api);
  private readonly ui = inject(UiService);
  protected readonly steps = PROGRESS_STEPS;
  protected readonly busy = signal(false);
  /** Local copy so the UI updates instantly after saving. */
  protected readonly status = signal<GiftProgressStatus>('NOT_STARTED');
  protected readonly note = signal('');
  protected readonly current = computed(() => progressIndex(this.status()));

  constructor() {
    // Re-sync local state whenever the parent passes fresh data.
    effect(() => {
      const p = this.progress();
      this.status.set(p?.status ?? 'NOT_STARTED');
      this.note.set(p?.note ?? '');
    });
  }

  async save(status: GiftProgressStatus) {
    this.busy.set(true);
    try {
      const res = await this.api.put<{ progress: GiftProgress }>(`/events/${this.eventId()}/my-assignment/progress`, {
        status,
        note: this.note().trim() || null,
      });
      this.status.set(res.progress.status);
      this.saved.emit(res.progress);
      this.ui.toast('Progress saved');
    } catch (err) {
      this.ui.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
