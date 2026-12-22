import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { authorizeMemberEdit, memberDirectory, failure, type AccessStore, type Grants } from "./access.ts";

const memberSelect = { id: true, name: true, email: true, root: true, status: true, roleId: true, sortOrder: true, subject: true } as const;
const roleSelect = { id: true, department: true, position: true, rank: true } as const;

export function mongoAccess(db: PrismaClient): AccessStore {
  return {
    credential(email) {
      return db.adminMember.findUnique({
        where: { email },
        select: { id: true, passwordHash: true },
      });
    },
    async challenge(c) {
      return db.$transaction(async (tx) => {
        const existing = await tx.passwordChallenge.findUnique({
          where: { email: c.email },
        });
        if (existing && existing.expiresAt.getTime() > Date.now() + 29 * 60000)
          return false;
        await tx.passwordChallenge.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        });
        const { email, ...changes } = c;
        await tx.passwordChallenge.upsert({
          where: { email },
          create: c,
          update: changes,
        });
        return true;
      });
    },
    async cancelChallenge(tokenHash) {
      await db.passwordChallenge.deleteMany({ where: { tokenHash } });
    },
    consumeChallenge(tokenHash, passwordHash, owner, expectedMemberId) {
      return db.$transaction(async (tx) => {
        const c = await tx.passwordChallenge.findUnique({
          where: { tokenHash },
        });
        if (!c || c.expiresAt <= new Date()) return false;
        if (
          !(await tx.passwordChallenge.deleteMany({ where: { tokenHash } }))
            .count
        )
          return false;
        if (c.purpose === "reset" && c.memberId) {
          if (
            !(
              await tx.adminMember.updateMany({
                where: { id: c.memberId, email: c.email },
                data: { passwordHash },
              })
            ).count
          )
            return false;
          await tx.adminSession.deleteMany({ where: { memberId: c.memberId } });
          return true;
        }
        if (
          c.purpose === "profile-reset" &&
          !!c.memberId &&
          c.memberId === expectedMemberId
        ) {
          if (
            !(
              await tx.adminMember.updateMany({
                where: {
                  id: c.memberId,
                  email: c.email,
                  OR: [{ root: true }, { status: "approved" }],
                },
                data: { passwordHash },
              })
            ).count
          )
            return false;
          await tx.adminSession.deleteMany({ where: { memberId: c.memberId } });
          return true;
        }
        if (
          c.purpose !== "register" ||
          (await tx.adminMember.findUnique({ where: { email: c.email } }))
        )
          return false;
        const root = c.email === owner;
        await tx.adminMember.create({
          data: {
            id: root ? "owner" : randomUUID(),
            email: c.email,
            subject: "invite:" + randomUUID(),
            passwordHash,
            root,
            status: root ? "approved" : "pending",
            roleId: null,
          },
        });
        return true;
      });
    },
    async identify({ email, subject, name, authoritative }, owner) {
      const root = email === owner && authoritative;
      if (email === owner && !root)
        throw failure(403, "Google-managed owner email required");
      return db.$transaction(async (tx) => {
        const known = await tx.adminMember.findUnique({ where: { subject } });
        if (known) return known;
        const invited = await tx.adminMember.findUnique({ where: { email } });
        if (invited) {
          if (
            !invited.subject.startsWith("invite:") ||
            !authoritative ||
            (invited.root && !root)
          )
            throw failure(403, "Identity mismatch");
          return tx.adminMember.update({
            where: { id: invited.id },
            data: { subject, name: invited.name || name },
          });
        }
        return tx.adminMember.create({
          data: {
            id: root ? "owner" : randomUUID(),
            email,
            name,
            subject,
            roleId: null,
            root,
            status: root ? "approved" : "pending",
          },
        });
      });
    },
    async issue(hash, memberId, expiresAt, expected) {
      await db.$transaction(async (tx) => {
        if (
          expected &&
          !(
            await tx.adminMember.updateMany({
              where: { id: memberId, passwordHash: expected },
              data: { sessionRevision: { increment: 1 } },
            })
          ).count
        )
          throw failure(401, "Credentials changed");
        await tx.adminSession.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        });
        await tx.adminSession.create({
          data: { tokenHash: hash, memberId, expiresAt },
        });
      });
    },
    async lookup(hash) {
      const s = await db.adminSession.findUnique({
        where: { tokenHash: hash },
      });
      if (!s?.memberId || s.expiresAt <= new Date()) return null;
      const member = await db.adminMember.findUnique({
        where: { id: s.memberId },
      });
      if (!member) return null;
      const role = member.roleId
        ? await db.adminRole.findUnique({ where: { id: member.roleId }, select: { ...roleSelect, grants: true } })
        : null;
      if (!role) return { member, grants: {}, role: null };
      const { grants, ...assignment } = role;
      return { member, grants: grants as Grants, role: assignment };
    },
    async revoke(hash) {
      await db.adminSession.deleteMany({ where: { tokenHash: hash } });
    },
    directory(actorId) {
      return db.$transaction(async tx => {
        const actor = await tx.adminMember.findUnique({ where: { id: actorId }, select: memberSelect });
        const role = actor?.roleId ? await tx.adminRole.findUnique({ where: { id: actor.roleId }, select: roleSelect }) : null;
        return memberDirectory(actor ?? undefined, role, department => tx.adminRole.findMany({
          where: { department }, select: roleSelect, orderBy: [{ department: "asc" }, { rank: "asc" }, { position: "asc" }],
        }), ids => tx.adminMember.findMany({ where: ids ? { root: false, roleId: { in: ids } } : {}, select: memberSelect }));
      });
    },
    async editProfile(id, name) {
      return (await db.adminMember.updateMany({ where: { id, OR: [{ root: true }, { status: "approved" }] }, data: { name } })).count > 0;
    },
    async invite(email, passwordHash) {
      const id = randomUUID();
      await db.adminMember.create({
        data: {
          id,
          email,
          subject: "invite:" + randomUUID(),
          roleId: null,
          passwordHash,
        },
      });
      return id;
    },
    async resetPassword(id, passwordHash) {
      return db.$transaction(async tx => {
        const target = await tx.adminMember.findFirst({
          where: { id, root: false },
          select: { ...memberSelect, passwordHash: true },
        });
        if (!target) return null;
        await tx.adminMember.update({ where: { id }, data: { passwordHash } });
        await tx.adminSession.deleteMany({ where: { memberId: id } });
        return {
          id: target.id,
          email: target.email,
          name: target.name,
          previousPasswordHash: target.passwordHash,
        };
      });
    },
    async restorePassword(id, passwordHash, expectedPasswordHash) {
      await db.adminMember.updateMany({
        where: { id, root: false, passwordHash: expectedPasswordHash },
        data: { passwordHash },
      });
    },
    editMember(actorId, id, data) {
      return db.$transaction(async (tx) => {
        const members = await tx.adminMember.findMany({ where: { id: { in: [actorId, id] } }, select: memberSelect });
        const actor = members.find(m => m.id === actorId), target = members.find(m => m.id === id);
        if (!target) return false;
        const ids = [...new Set([actor?.roleId, target.roleId, data.roleId].filter((v): v is string => !!v))];
        const roles = await tx.adminRole.findMany({ where: { id: { in: ids } }, select: roleSelect });
        authorizeMemberEdit(actor, target, roles, data.roleId);
        if (data.roleId && !roles.some(r => r.id === data.roleId)) throw failure(409, "Role not found");
        // Include every document used to authorize the edit in the transaction's write set.
        if (!actor!.root) await tx.adminMember.update({ where: { id: actorId }, data: { sessionRevision: { increment: 1 } } });
        if (ids.length) await tx.adminRole.updateMany({ where: { id: { in: ids } }, data: { revision: { increment: 1 } } });
        await tx.adminMember.update({ where: { id }, data });
        return true;
      });
    },
    deleteMember(id) {
      return db.$transaction(async (tx) => {
        if (
          !(await tx.adminMember.deleteMany({ where: { id, root: false } }))
            .count
        )
          return false;
        await tx.adminSession.deleteMany({ where: { memberId: id } });
        await tx.passwordChallenge.deleteMany({ where: { memberId: id } });
        return true;
      });
    },
    async roles() {
      return (
        await db.adminRole.findMany({
          orderBy: [{ department: "asc" }, { position: "asc" }],
        })
      ).map((r) => ({ ...r, grants: r.grants as Grants }));
    },
    async saveRole(id, data) {
      if (id)
        return (
          (await db.adminRole.updateMany({ where: { id }, data })).count > 0
        );
      await db.adminRole.create({ data: { id: randomUUID(), ...data } });
      return true;
    },
    deleteRole(id) {
      return db.$transaction(async (tx) => {
        if (await tx.adminMember.count({ where: { roleId: id } }))
          throw failure(409, "Role is in use");
        return (await tx.adminRole.deleteMany({ where: { id } })).count > 0;
      });
    },
  };
}
