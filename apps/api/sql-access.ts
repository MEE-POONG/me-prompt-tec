import { randomUUID } from "node:crypto";
import type { Database } from "./database.ts";
import { authorizeMemberEdit, memberDirectory, failure, type Member, type Role, type AccessStore, type DepartmentRole } from "./access.ts";

const fields =
  'm.id, m.email, m.name, m.status, m.role_id AS "roleId", m.sort_order AS "sortOrder", m.root, m.subject';
type MemberRow = Member & Record<string, unknown>;
type RoleRow = DepartmentRole & Record<string, unknown>;
export function sqlAccess(db: Database): AccessStore {
  return {
    async credential(email) {
      return (
        (
          await db.query<{ id: string; passwordHash: string | null }>(
            'SELECT id,password_hash AS "passwordHash" FROM admin_members WHERE email=$1',
            [email],
          )
        ).rows[0] ?? null
      );
    },
    async challenge(c) {
      return db.transaction(async (tx) => {
        await tx.query(
          "DELETE FROM admin_password_challenges WHERE expires_at<=now()",
        );
        return (
          (
            await tx.query(
              "INSERT INTO admin_password_challenges(email,token_hash,member_id,purpose,expires_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(email) DO UPDATE SET token_hash=excluded.token_hash,member_id=excluded.member_id,purpose=excluded.purpose,expires_at=excluded.expires_at WHERE admin_password_challenges.expires_at<=now()+interval '29 minutes' RETURNING email",
              [c.email, c.tokenHash, c.memberId, c.purpose, c.expiresAt],
            )
          ).rows.length > 0
        );
      });
    },
    async cancelChallenge(hash) {
      await db.query(
        "DELETE FROM admin_password_challenges WHERE token_hash=$1",
        [hash],
      );
    },
    consumeChallenge(hash, passwordHash, owner, expectedMemberId) {
      return db.transaction(async (tx) => {
        const {
          rows: [c],
        } = await tx.query<{
          email: string;
          member_id: string | null;
          purpose: string;
        }>(
          "DELETE FROM admin_password_challenges WHERE token_hash=$1 AND expires_at>now() RETURNING email,member_id,purpose",
          [hash],
        );
        if (!c) return false;
        if (c.purpose === "reset" && c.member_id) {
          const updated = await tx.query(
            "UPDATE admin_members SET password_hash=$3 WHERE id=$1 AND email=$2 RETURNING id",
            [c.member_id, c.email, passwordHash],
          );
          if (!updated.rows.length) return false;
          await tx.query("DELETE FROM admin_sessions WHERE member_id=$1", [
            c.member_id,
          ]);
          return true;
        }
        if (
          c.purpose === "profile-reset" &&
          c.member_id &&
          c.member_id === expectedMemberId
        ) {
          const updated = await tx.query(
            "UPDATE admin_members SET password_hash=$3 WHERE id=$1 AND email=$2 AND (root OR status='approved') RETURNING id",
            [c.member_id, c.email, passwordHash],
          );
          if (!updated.rows.length) return false;
          await tx.query("DELETE FROM admin_sessions WHERE member_id=$1", [
            c.member_id,
          ]);
          return true;
        }
        if (c.purpose !== "register") return false;
        const root = c.email === owner;
        return (
          (
            await tx.query(
              "INSERT INTO admin_members(id,email,password_hash,root,status) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id",
              [
                root ? "owner" : randomUUID(),
                c.email,
                passwordHash,
                root,
                root ? "approved" : "pending",
              ],
            )
          ).rows.length > 0
        );
      });
    },
    async identify(identity, owner) {
      return db.transaction(async (tx) => {
        const { subject, email, name, authoritative } = identity;
        const root = email === owner && authoritative;
        const {
          rows: [known],
        } = await tx.query<Member & Record<string, unknown>>(
          "SELECT " +
            fields +
            " FROM admin_members m WHERE subject=$1 OR email=$2 ORDER BY (subject=$1) DESC NULLS LAST LIMIT 1 FOR UPDATE",
          [subject, email],
        );
        if (known) {
          if (known.subject === subject) return known;
          if (known.subject || !authoritative || (known.root && !root))
            throw failure(403, "Identity mismatch");
          const {
            rows: [bound],
          } = await tx.query<Member & Record<string, unknown>>(
            "UPDATE admin_members m SET subject=$2,name=coalesce(nullif(name,''),$3) WHERE id=$1 RETURNING " +
              fields,
            [known.id, subject, name],
          );
          return bound;
        }
        if (email === owner && !root)
          throw failure(403, "Google-managed owner email required");
        const {
          rows: [created],
        } = await tx.query<Member & Record<string, unknown>>(
          "INSERT INTO admin_members AS m (id,email,subject,name,status,root) VALUES ($1,$2,$3,$4,$5,$6) RETURNING " +
            fields,
          [
            root ? "owner" : randomUUID(),
            email,
            subject,
            name,
            root ? "approved" : "pending",
            root,
          ],
        );
        return created;
      });
    },
    async issue(hash, id, expires, expected) {
      await db.transaction(async (tx) => {
        if (
          expected &&
          !(
            await tx.query(
              "SELECT 1 FROM admin_members WHERE id=$1 AND password_hash=$2 FOR UPDATE",
              [id, expected],
            )
          ).rows.length
        )
          throw failure(401, "Credentials changed");
        await tx.query("DELETE FROM admin_sessions WHERE expires_at <= now()");
        await tx.query(
          "INSERT INTO admin_sessions(token_hash,member_id,expires_at) VALUES ($1,$2,$3)",
          [hash, id, expires],
        );
      });
    },
    async lookup(hash) {
      const {
        rows: [m],
      } = await db.query<
        MemberRow & { grants: Role["grants"]; rank: number | null; department: string; position: string }
      >(
        "SELECT " +
          fields +
          ", r.grants, r.rank, r.department, r.position FROM admin_sessions s JOIN admin_members m ON s.member_id=m.id LEFT JOIN admin_roles r ON r.id=m.role_id WHERE s.token_hash=$1 AND s.expires_at>now()",
        [hash],
      );
      if (!m) return null;
      const role = m.roleId && m.rank !== null
        ? { id: m.roleId, department: m.department, position: m.position, rank: m.rank }
        : null;
      return { member: m, grants: m.grants || {}, role };
    },
    async revoke(hash) {
      await db.query("DELETE FROM admin_sessions WHERE token_hash=$1", [hash]);
    },
    directory(actorId) {
      return db.transaction(async tx => {
        const actor = (await tx.query<MemberRow>(`SELECT ${fields} FROM admin_members m WHERE id=$1 FOR SHARE`, [actorId])).rows[0];
        const role = actor?.roleId ? (await tx.query<RoleRow>("SELECT id,department,position,rank FROM admin_roles WHERE id=$1 FOR SHARE", [actor.roleId])).rows[0] : null;
        return memberDirectory(actor, role, async department =>
          (await tx.query<RoleRow>("SELECT id,department,position,rank FROM admin_roles WHERE $1::text IS NULL OR department=$1 ORDER BY department,rank,position FOR SHARE", [department ?? null])).rows,
          async ids => (await tx.query<MemberRow>(`SELECT ${fields} FROM admin_members m WHERE $1::text[] IS NULL OR (NOT root AND role_id=ANY($1))`, [ids ?? null])).rows);
      });
    },
    async editProfile(id, name) {
      return (await db.query("UPDATE admin_members SET name=$2 WHERE id=$1 AND (root OR status='approved') RETURNING id", [id, name])).rows.length > 0;
    },
    async invite(email, passwordHash) {
      const id = randomUUID();
      await db.query("INSERT INTO admin_members(id,email,password_hash) VALUES ($1,$2,$3)", [
        id, email, passwordHash,
      ]);
      return id;
    },
    async resetPassword(id, passwordHash) {
      return db.transaction(async tx => {
        const {
          rows: [target],
        } = await tx.query<{
          id: string;
          email: string;
          name: string;
          previousPasswordHash: string | null;
        }>(
          'SELECT id,email,name,password_hash AS "previousPasswordHash" FROM admin_members WHERE id=$1 AND NOT root FOR UPDATE',
          [id],
        );
        if (!target) return null;
        await tx.query("UPDATE admin_members SET password_hash=$2 WHERE id=$1", [
          id,
          passwordHash,
        ]);
        await tx.query("DELETE FROM admin_sessions WHERE member_id=$1", [id]);
        return target;
      });
    },
    async restorePassword(id, passwordHash, expectedPasswordHash) {
      await db.query(
        "UPDATE admin_members SET password_hash=$2 WHERE id=$1 AND NOT root AND password_hash=$3",
        [id, passwordHash, expectedPasswordHash],
      );
    },
    editMember(actorId, id, m) {
      return db.transaction(async tx => {
        const { rows } = await tx.query<MemberRow>(`SELECT ${fields} FROM admin_members m WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE`, [[actorId, id]]);
        const actor = rows.find(row => row.id === actorId), target = rows.find(row => row.id === id);
        if (!target) return false;
        const roles = (await tx.query<RoleRow>("SELECT id,department,position,rank FROM admin_roles WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE", [[actor?.roleId, target.roleId, m.roleId].filter(Boolean)])).rows;
        authorizeMemberEdit(actor, target, roles, m.roleId);
        await tx.query("UPDATE admin_members SET status=$2, role_id=$3, name=coalesce($4,name), sort_order=CASE WHEN $5 THEN $6 ELSE sort_order END WHERE id=$1",
          [id, m.status, m.roleId, m.name ?? null, m.sortOrder !== undefined, m.sortOrder ?? null]);
        return true;
      });
    },
    async deleteMember(id) {
      return (
        (
          await db.query(
            "DELETE FROM admin_members WHERE id=$1 AND NOT root RETURNING id",
            [id],
          )
        ).rows.length > 0
      );
    },
    async roles() {
      return (
        await db.query<Role & Record<string, unknown>>(
          "SELECT * FROM admin_roles ORDER BY department,position",
        )
      ).rows;
    },
    async saveRole(id, role) {
      const args = [
        id ?? randomUUID(),
        role.department,
        role.position,
        JSON.stringify(role.grants),
        role.rank ?? null,
      ];
      return (
        (
          await db.query(
            id
              ? "UPDATE admin_roles SET department=$2,position=$3,grants=$4,rank=coalesce($5,rank) WHERE id=$1 RETURNING id"
              : "INSERT INTO admin_roles(id,department,position,grants,rank) VALUES ($1,$2,$3,$4,coalesce($5,3)) RETURNING id",
            args,
          )
        ).rows.length > 0
      );
    },
    async deleteRole(id) {
      return (
        (
          await db.query("DELETE FROM admin_roles WHERE id=$1 RETURNING id", [
            id,
          ])
        ).rows.length > 0
      );
    },
  };
}
