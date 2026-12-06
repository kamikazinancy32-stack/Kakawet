/**
 * App-wide UI feedback: toasts and confirmation dialogs, both driven by signals.
 * The <app-ui-host> component (in the shell) renders whatever is in these signals.
 */
import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class UiService {
  readonly toasts = signal<Toast[]>([]);
  readonly confirmation = signal<PendingConfirm | null>(null);
  private nextId = 1;

  toast(message: string, kind: Toast['kind'] = 'success') {
    const id = this.nextId++;
    this.toasts.update((list) => [...list, { id, kind, message }]);
    setTimeout(() => this.dismiss(id), kind === 'error' ? 6000 : 3500);
  }
  error(message: string) {
    this.toast(message, 'error');
  }
  dismiss(id: number) {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  /** `if (await ui.confirm({...})) { ... }` */
  confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => this.confirmation.set({ ...options, resolve }));
  }
  resolveConfirm(ok: boolean) {
    this.confirmation()?.resolve(ok);
    this.confirmation.set(null);
  }
}
