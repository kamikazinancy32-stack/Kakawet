/**
 * All pages. `loadComponent` lazy-loads each page only when it is visited,
 * keeping the first download small.
 */
import type { Routes } from '@angular/router';
import { authGuard, guestGuard, passwordSetupGuard, platformAdminGuard } from './core/guards';
import { Shell } from './layout/shell';

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./features/landing/landing').then((m) => m.Landing), title: 'Kakawet · Gift exchanges, beautifully secret' },
  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./features/auth/login').then((m) => m.Login), title: 'Sign in · Kakawet' },
  { path: 'register', canActivate: [guestGuard], loadComponent: () => import('./features/auth/register').then((m) => m.Register), title: 'Create account · Kakawet' },
  { path: 'set-password', canActivate: [passwordSetupGuard], loadComponent: () => import('./features/auth/set-password').then((m) => m.SetPassword), title: 'Choose your password · Kakawet' },
  // The join page works signed-out too (it shows the group, then asks you to sign in).
  { path: 'join', loadComponent: () => import('./features/groups/join-group').then((m) => m.JoinGroup), title: 'Join a group · Kakawet' },
  { path: 'join/:token', loadComponent: () => import('./features/groups/join-group').then((m) => m.JoinGroup), title: 'Join a group · Kakawet' },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.DashboardPage), title: 'Home · Kakawet' },
      { path: 'profile', loadComponent: () => import('./features/account/profile').then((m) => m.Profile), title: 'Profile · Kakawet' },
      { path: 'settings', loadComponent: () => import('./features/account/settings').then((m) => m.Settings), title: 'Settings · Kakawet' },
      { path: 'notifications', loadComponent: () => import('./features/account/notifications').then((m) => m.Notifications), title: 'Notifications · Kakawet' },
      { path: 'gifts', loadComponent: () => import('./features/events/gift-progress').then((m) => m.GiftProgressPage), title: 'My gifts · Kakawet' },

      { path: 'groups', loadComponent: () => import('./features/groups/groups-list').then((m) => m.GroupsList), title: 'Groups · Kakawet' },
      { path: 'groups/new', loadComponent: () => import('./features/groups/group-create').then((m) => m.GroupCreate), title: 'New group · Kakawet' },
      { path: 'groups/:groupId', loadComponent: () => import('./features/groups/group-detail').then((m) => m.GroupDetailPage), title: 'Group · Kakawet' },
      { path: 'groups/:groupId/members', loadComponent: () => import('./features/groups/group-members').then((m) => m.GroupMembers), title: 'Members · Kakawet' },
      { path: 'groups/:groupId/events/new', loadComponent: () => import('./features/events/event-form').then((m) => m.EventForm), title: 'New event · Kakawet' },

      { path: 'events/:eventId', loadComponent: () => import('./features/events/event-detail').then((m) => m.EventDetailPage), title: 'Event · Kakawet' },
      { path: 'events/:eventId/edit', loadComponent: () => import('./features/events/event-form').then((m) => m.EventForm), title: 'Edit event · Kakawet' },
      { path: 'events/:eventId/wishlist', loadComponent: () => import('./features/events/wishlist').then((m) => m.WishlistPage), title: 'My wishlist · Kakawet' },
      { path: 'events/:eventId/reveal', loadComponent: () => import('./features/events/reveal').then((m) => m.Reveal), title: 'The reveal · Kakawet' },
      { path: 'events/:eventId/recipient', loadComponent: () => import('./features/events/recipient').then((m) => m.RecipientPage), title: 'Your recipient · Kakawet' },

      { path: 'admin', canActivate: [platformAdminGuard], loadComponent: () => import('./features/admin/platform-admin').then((m) => m.PlatformAdmin), title: 'Platform admin · Kakawet' },
    ],
  },
  { path: '**', loadComponent: () => import('./features/not-found').then((m) => m.NotFound), title: 'Not found · Kakawet' },
];
