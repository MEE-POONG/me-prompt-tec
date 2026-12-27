import { z } from "zod";

export const pages = [
  "company",
  "website-content",
  "projects",
  "people",
  "cohorts",
  "partners",
  "services",
  "network-nodes",
  "internship-applications",
] as const;
export const actions = ["view", "create", "edit", "delete"] as const;
export type Action = (typeof actions)[number];
export type Grants = Partial<Record<(typeof pages)[number], Action[]>>;
export const grantSchema = z
  .partialRecord(z.enum(pages), z.array(z.enum(actions)).max(4))
  .refine(
    (grants) =>
      Object.values(grants).every(
        (list) => !list?.length || list.includes("view"),
      ),
    "A writable page must also be visible",
  );
export const roleForm = z.strictObject({
  department: z.string().trim().min(1).max(120),
  position: z.string().trim().min(1).max(120),
  rank: z.number().int().min(1).max(3).optional(),
  grants: grantSchema,
});
export const emailField = z
  .string()
  .trim()
  .pipe(z.email().max(254))
  .transform((s) => s.toLowerCase());
export const memberForm = z
  .strictObject({
    name: z.string().trim().max(160).optional(),
    sortOrder: z.number().int().min(1).max(99999).nullable().optional(),
    status: z.enum(["pending", "approved", "suspended"]),
    roleId: z.string().uuid().nullable(),
  })
  .refine(
    (m) => m.status !== "approved" || m.roleId !== null,
    "Approved members require a role",
  );
export interface Member {
  id: string;
  email: string;
  name: string;
  status: string;
  roleId: string | null;
  sortOrder: number | null;
  root: boolean;
  subject: string | null;
}
export interface Identity {
  email: string;
  subject: string;
  name: string;
  authoritative: boolean;
}
export interface Role {
  id: string;
  department: string;
  position: string;
  rank: number;
  grants: Grants;
}
export type DepartmentRole = Pick<Role, "id" | "department" | "position" | "rank">;

export function managesRole(actorRole: DepartmentRole | null, targetRole: DepartmentRole | null) {
  return !!actorRole && !!targetRole && actorRole.rank <= 2 &&
    actorRole.department === targetRole.department && actorRole.rank <= targetRole.rank;
}

export function authorizeMemberEdit(actor: Member | undefined, target: Member, roles: DepartmentRole[], nextRoleId: string | null) {
  if (target.root || actor?.id === target.id) throw failure(403, "Use personal profile");
  if (actor?.root) return;
  const roleFor = (id: string | null) => roles.find(role => role.id === id) ?? null;
  if (actor?.status !== "approved" || !managesRole(roleFor(actor.roleId), roleFor(target.roleId)) ||
    !managesRole(roleFor(actor.roleId), roleFor(nextRoleId))) throw failure(403, "Outside department or rank");
}

// Both storage backends call this inside a transaction with the current membership.
export async function memberDirectory(actor: Member | undefined, role: DepartmentRole | null,
  readRoles: (department?: string) => Promise<DepartmentRole[]>, readMembers: (roleIds?: string[]) => Promise<Member[]>) {
  if (!actor || (!actor.root && actor.status !== "approved")) throw failure(403, "Inactive membership");
  const manager = !!role && role.rank <= 2;
  const roles = actor.root ? await readRoles() : manager ? await readRoles(role!.department) : role ? [role] : [];
  const people = actor.root ? await readMembers() : manager ? await readMembers(roles.map(r => r.id)) : [actor];
  const byId = new Map(roles.map(r => [r.id, r]));
  const members = people.map(person => {
    const assigned = byId.get(person.roleId ?? "") ?? null;
    return { ...publicMember(person), role: assigned, canManage: !person.root && person.id !== actor.id && (actor.root || managesRole(role, assigned)) };
  }).sort((a, b) => Number(b.root) - Number(a.root) ||
    (a.role?.department ?? "").localeCompare(b.role?.department ?? "", "th") ||
    (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity) ||
    (a.name || a.email).localeCompare(b.name || b.email, "th") || a.id.localeCompare(b.id));
  return { members, roleOptions: roles.filter(r => actor.root || managesRole(role, r)) };
}
export type Purpose = "register" | "reset" | "profile-reset";
export interface Challenge {
  email: string;
  tokenHash: string;
  memberId: string | null;
  purpose: Purpose;
  expiresAt: Date;
}
export interface AccessStore {
  credential(
    email: string,
  ): Promise<{ id: string; passwordHash: string | null } | null>;
  challenge(challenge: Challenge): Promise<boolean>;
  cancelChallenge(tokenHash: string): Promise<void>;
  consumeChallenge(
    hash: string,
    passwordHash: string,
    owner: string,
    expectedMemberId?: string,
  ): Promise<boolean>;
  identify(identity: Identity, owner: string): Promise<Member>;
  issue(
    hash: string,
    memberId: string,
    expires: Date,
    expectedPasswordHash?: string,
  ): Promise<void>;
  lookup(hash: string): Promise<{ member: Member; grants: Grants; role: DepartmentRole | null } | null>;
  revoke(hash: string): Promise<void>;
  directory(actorId: string): ReturnType<typeof memberDirectory>;
  editProfile(actorId: string, name: string): Promise<boolean>;
  invite(email: string, passwordHash: string | null): Promise<string>;
  resetPassword(
    id: string,
    passwordHash: string,
  ): Promise<PasswordResetTarget | null>;
  restorePassword(
    id: string,
    passwordHash: string | null,
    expectedPasswordHash: string,
  ): Promise<void>;
  editMember(actorId: string, id: string, data: z.output<typeof memberForm>): Promise<boolean>;
  deleteMember(id: string): Promise<boolean>;
  roles(): Promise<Role[]>;
  saveRole(
    id: string | null,
    data: z.output<typeof roleForm>,
  ): Promise<boolean>;
  deleteRole(id: string): Promise<boolean>;
}
export interface PasswordResetTarget {
  id: string;
  email: string;
  name: string;
  previousPasswordHash: string | null;
}
export function failure(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode });
}
export function publicMember(m: Member) {
  return {
    id: m.id,
    email: m.email,
    name: m.name,
    status: m.status,
    roleId: m.roleId,
    sortOrder: m.sortOrder ?? null,
    root: m.root,
  };
}
