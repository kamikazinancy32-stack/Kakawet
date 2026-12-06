/**
 * "Something worth celebrating just happened" - currently: a successful
 * sign-in or sign-up. Pages call `celebrate()` AFTER the server confirmed it;
 * the <app-welcome-celebration> host (mounted once in the app root) shows it.
 *
 * The state lives only in memory, on purpose: refreshing the page or moving
 * between routes never replays the celebration.
 */
import { Injectable, signal } from '@angular/core';

export interface Celebration {
  id: number;
  kind: 'signin' | 'signup';
  name: string;
}

@Injectable({ providedIn: 'root' })
export class CelebrationService {
  private nextId = 1;
  private readonly _current = signal<Celebration | null>(null);
  readonly current = this._current.asReadonly();

  celebrate(kind: Celebration['kind'], name: string) {
    this._current.set({ id: this.nextId++, kind, name });
  }

  dismiss() {
    this._current.set(null);
  }
}
