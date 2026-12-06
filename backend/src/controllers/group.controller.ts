import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth.js';
import * as events from '../services/event.service.js';
import * as groups from '../services/group.service.js';
import * as invitations from '../services/invitation.service.js';
import {
  changeRoleSchema,
  createEventSchema,
  createGroupSchema,
  createInvitationSchema,
  createManagedProfileSchema,
  idParam,
  updateGroupSchema,
} from '../validators/index.js';

const groupId = (req: Request) => idParam.parse(req.params.groupId);

export async function list(req: Request, res: Response) {
  res.json({ groups: await groups.listMyGroups(currentUser(req).id) });
}

export async function create(req: Request, res: Response) {
  const input = createGroupSchema.parse(req.body);
  const group = await groups.createGroup(currentUser(req).id, input);
  res.status(201).json({ group: await groups.getGroup(group.id, currentUser(req).id) });
}

export async function get(req: Request, res: Response) {
  res.json({ group: await groups.getGroup(groupId(req), currentUser(req).id) });
}

export async function update(req: Request, res: Response) {
  const input = updateGroupSchema.parse(req.body);
  res.json({ group: await groups.updateGroup(groupId(req), currentUser(req).id, input) });
}

export async function archive(req: Request, res: Response) {
  res.json({ group: await groups.setArchived(groupId(req), currentUser(req).id, true) });
}

export async function reopen(req: Request, res: Response) {
  res.json({ group: await groups.setArchived(groupId(req), currentUser(req).id, false) });
}

export async function leave(req: Request, res: Response) {
  await groups.leaveGroup(groupId(req), currentUser(req).id);
  res.status(204).end();
}

// Members
export async function members(req: Request, res: Response) {
  res.json({ members: await groups.listMembers(groupId(req), currentUser(req).id) });
}

export async function approveMember(req: Request, res: Response) {
  await groups.approveMember(groupId(req), currentUser(req).id, idParam.parse(req.params.membershipId));
  res.status(204).end();
}

export async function changeRole(req: Request, res: Response) {
  const { role } = changeRoleSchema.parse(req.body);
  await groups.changeRole(groupId(req), currentUser(req).id, idParam.parse(req.params.membershipId), role);
  res.status(204).end();
}

export async function removeMember(req: Request, res: Response) {
  await groups.removeMember(groupId(req), currentUser(req).id, idParam.parse(req.params.membershipId));
  res.status(204).end();
}

// Managed profiles
export async function createManagedProfile(req: Request, res: Response) {
  const { displayName } = createManagedProfileSchema.parse(req.body);
  res.status(201).json(await groups.createManagedProfile(groupId(req), currentUser(req).id, displayName));
}

export async function resetManagedProfileCode(req: Request, res: Response) {
  res.json(await groups.resetManagedProfileCode(groupId(req), currentUser(req).id, idParam.parse(req.params.userId)));
}

// Invitations
export async function listInvitations(req: Request, res: Response) {
  res.json({ invitations: await invitations.listInvitations(groupId(req), currentUser(req).id) });
}

export async function createInvitation(req: Request, res: Response) {
  const input = createInvitationSchema.parse(req.body);
  res.status(201).json(await invitations.createInvitation(groupId(req), currentUser(req).id, input));
}

export async function revokeInvitation(req: Request, res: Response) {
  await invitations.revokeInvitation(groupId(req), currentUser(req).id, idParam.parse(req.params.invitationId));
  res.status(204).end();
}

// Events within a group
export async function listEvents(req: Request, res: Response) {
  res.json({ events: await events.listGroupEvents(groupId(req), currentUser(req).id) });
}

export async function createEvent(req: Request, res: Response) {
  const input = createEventSchema.parse(req.body);
  res.status(201).json({ event: await events.createEvent(groupId(req), currentUser(req).id, input) });
}
