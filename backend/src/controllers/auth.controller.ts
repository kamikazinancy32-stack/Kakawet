/**
 * Controllers are intentionally THIN: read & validate the request, call a
 * service, send the response. Business rules live in the services.
 */
import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth.js';
import * as auth from '../services/auth.service.js';
import { changePasswordSchema, loginSchema, registerSchema, setPasswordSchema, updateProfileSchema } from '../validators/index.js';

export async function register(req: Request, res: Response) {
  const input = registerSchema.parse(req.body);
  const user = await auth.register(input);
  await auth.createSession(res, user.id, req.get('user-agent'));
  res.status(201).json({ user });
}

export async function login(req: Request, res: Response) {
  const { identifier, password } = loginSchema.parse(req.body);
  const user = await auth.verifyCredentials(identifier, password);
  await auth.createSession(res, user.id, req.get('user-agent'));
  res.json({ user });
}

export async function logout(req: Request, res: Response) {
  await auth.destroySession(res, req.sessionId);
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  res.json({ user: await auth.getSelf(currentUser(req).id) });
}

export async function setInitialPassword(req: Request, res: Response) {
  const { newPassword } = setPasswordSchema.parse(req.body);
  res.json({ user: await auth.setInitialPassword(currentUser(req).id, req.sessionId!, newPassword) });
}

export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  await auth.changePassword(currentUser(req).id, req.sessionId!, currentPassword, newPassword);
  res.status(204).end();
}

export async function updateProfile(req: Request, res: Response) {
  const data = updateProfileSchema.parse(req.body);
  res.json({ user: await auth.updateProfile(currentUser(req).id, data) });
}

export async function signOutOthers(req: Request, res: Response) {
  const count = await auth.signOutOtherSessions(currentUser(req).id, req.sessionId!);
  res.json({ signedOut: count });
}
