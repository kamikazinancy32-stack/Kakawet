/**
 * Thin wrapper around HttpClient for WRITE operations (POST/PATCH/PUT/DELETE).
 *
 * Reads use Angular's signal-based `httpResource` directly in components
 * (it gives `.value()`, `.isLoading()` and `.error()` signals for free).
 *
 * Why relative URLs ("/api/...")? In development Angular's dev server proxies
 * /api to the Express backend (see proxy.conf.json). Same-origin requests mean
 * cookies "just work" and Angular automatically attaches the CSRF header.
 */
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ApiErrorBody } from './models';

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  post<T = unknown>(url: string, body: unknown = {}): Promise<T> {
    return firstValueFrom(this.http.post<T>(`/api${url}`, body));
  }
  patch<T = unknown>(url: string, body: unknown): Promise<T> {
    return firstValueFrom(this.http.patch<T>(`/api${url}`, body));
  }
  put<T = unknown>(url: string, body: unknown): Promise<T> {
    return firstValueFrom(this.http.put<T>(`/api${url}`, body));
  }
  delete<T = unknown>(url: string): Promise<T> {
    return firstValueFrom(this.http.delete<T>(`/api${url}`));
  }
  get<T>(url: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(`/api${url}`));
  }
}

/** Turns any error into a friendly sentence for the UI. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as Partial<ApiErrorBody> | null;
    if (body?.error?.message) return body.error.message;
    if (err.status === 0) return 'Cannot reach the Kakawet server. Check your connection.';
  }
  return fallback;
}

export function errorCode(err: unknown): string | null {
  if (err instanceof HttpErrorResponse) return (err.error as Partial<ApiErrorBody> | null)?.error?.code ?? null;
  return null;
}
