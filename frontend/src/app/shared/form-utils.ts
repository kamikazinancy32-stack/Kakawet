/**
 * Reactive-forms helpers: a field-error component and money conversions.
 */
import { Component, input } from '@angular/core';
import type { AbstractControl } from '@angular/forms';

/** Shows the first validation message for a control once the user has touched it. */
@Component({
  selector: 'app-field-error',
  template: `
    @if (control().invalid && (control().touched || control().dirty)) {
      <p class="field-error" role="alert">{{ message() }}</p>
    }
  `,
})
export class FieldError {
  readonly control = input.required<AbstractControl>();
  readonly label = input('This field');

  protected message(): string {
    const e = this.control().errors ?? {};
    if (e['required']) return `${this.label()} is required.`;
    if (e['email']) return 'Please enter a valid email address.';
    if (e['minlength']) return `${this.label()} must be at least ${e['minlength'].requiredLength} characters.`;
    if (e['maxlength']) return `${this.label()} must be at most ${e['maxlength'].requiredLength} characters.`;
    if (e['min']) return `${this.label()} must be at least ${e['min'].min}.`;
    if (e['pattern']) return `${this.label()} has an invalid format.`;
    if (e['server']) return e['server'];
    return `${this.label()} is invalid.`;
  }
}

/** "12.50" → 1250 (cents). Empty → null. */
export function toCents(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function fromCents(cents: number | null | undefined): string {
  return cents == null ? '' : String(cents / 100);
}

/** Normalises optional URLs/text from a form: empty strings become null. */
export const orNull = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
