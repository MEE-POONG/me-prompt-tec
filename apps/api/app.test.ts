import sharp from "sharp";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { buildApp } from "./app.ts";
import { openStore } from "./config.ts";
import type { GoogleProvider } from "./google.ts";
import { resourceImages } from "./resource-images.ts";

interface PublicSite {
  latest_cohort_id: string | null;
  projects: { title: string }[];
  contributors: { person_id: string }[];
  cohort_members: { person_id: string }[];
  people: { id: string }[];
  services: { id: string; name: string; english: { name?: string } }[];
}

const origin = "http://localhost:4318";
const owner="owner@example.test";
const delivered=new Map<string,string>();
const otpDelivered=new Map<string,string>();
const temporaryDelivered=new Map<string,string>();
const failTemporaryFor=new Set<string>();
const mailer={
  async send(to:string,_purpose:"register"|"reset",link:string){delivered.set(to,link);},
  async sendOtp(to:string,code:string){otpDelivered.set(to,code);},
  async sendTemporaryPassword(to:string,password:string){
    if (failTemporaryFor.has(to)) throw new Error("fixture SMTP failure");
    temporaryDelivered.set(to,password);
  },
};
const google:GoogleProvider={start(state,nonce,verifier){return "https://example.test/test?"+new URLSearchParams({state,nonce,verifier});},async exchange(code){return {subject:"sub-"+code,email:code+"@example.test",name:code,authoritative:true};}};
let db: Awaited<ReturnType<typeof openStore>>;
let app: Awaited<ReturnType<typeof buildApp>>;

before(async () => {
  const url=process.env.TEST_MONGO_URL;
  if(url && !/^mongodb:\/\/127\.0\.0\.1:\d+\/admin_qa_[a-z0-9_]+\?/.test(url)) throw new Error("Use a new local admin_qa_ database");
  db = await openStore(url,"memory://");
  app = await buildApp({ store:db.store, google, mailer, owner, origin, noticeVersion: "test-v1" });
});
after(async () => {
  await app?.close();
  await db?.close();
});

test("anonymous admin startup returns null only for the optional session check", async () => {
  const optional = await app.inject("/api/admin/session?optional=1");
  assert.equal(optional.statusCode, 200);
  assert.equal(optional.json(), null);
  assert.equal((await app.inject("/api/admin/session")).statusCode, 401);
});

async function session(who="owner") {
  const start=await app.inject("/api/admin/auth/google");
  const state=new URL(start.headers.location!).searchParams.get("state");
  const callback=await app.inject({url:"/api/admin/auth/google/callback?"+new URLSearchParams({state:state!,code:who}),headers:{cookie:start.headers["set-cookie"]!.toString().split(";")[0]}});
  assert.equal(callback.headers.location,origin+"/");
  const header=callback.headers["set-cookie"];
  assert.ok(Array.isArray(header));
  const sessionCookie=header.find(c=>c.startsWith("company_session="))!;
  assert.match(sessionCookie,/HttpOnly; SameSite=Strict/i);
  const cookie=sessionCookie.split(";")[0];
  return { origin, cookie };
}

async function create(table: string, payload: Record<string, unknown>, headers: Awaited<ReturnType<typeof session>>) {
  const result = await app.inject({ method: "POST", url: `/api/admin/${table}`, headers, payload });
  assert.equal(result.statusCode, 201, result.body);
  return result.json<{ id: string }>();
}

test("the configured owner can set a first password by proving mailbox ownership",async()=>{
  const post=(path:string,payload:Record<string,unknown>)=>app.inject({method:"POST",url:"/api/admin/auth/"+path,headers:{origin},payload});
  assert.equal((await post("reset",{email:owner})).statusCode,202);
  assert.equal(await db.store.access.credential(owner),null);
  const link=new URL(delivered.get(owner)!);
  const token=new URLSearchParams(link.hash.slice(1)).get("account_token");
  const password="fixture-owner-password-only";
  assert.equal((await post("confirm",{token,password})).statusCode,204);
  const result=await post("password",{email:owner,password});
  assert.equal(result.statusCode,204);
  const cookie=result.cookies[0];
  assert.equal((await app.inject({url:"/api/admin/session",headers:{cookie:cookie.name+"="+cookie.value}})).json().member.root,true);
});

test("published staff and interns share one portfolio, and unpublished links stay hidden", async () => {
  const headers = await session();
  const person = await create("people", { slug: "staff", display_name: "Staff", is_staff: true, published: true }, headers);
  const intern = await create("people", { slug: "intern", display_name: "Intern", published: true }, headers);
  const draft = await create("people", { slug: "draft", display_name: "Hidden person" }, headers);

  await create("cohorts", { slug: "older", name: "Older", starts_on: "2020-01-01", published: true }, headers);
  const cohort = await create("cohorts", {
    slug: "newer", name: "Newer", starts_on: "2023-01-01", published: true,
    members: [{ person_id: intern.id }, { person_id: draft.id }],
  }, headers);
  await create("cohorts", { slug: "draft", name: "Hidden cohort", starts_on: "2024-01-01" }, headers);
  const projectFields = {
    slug: "project", title: "Public work", published: true,
    contributors: [{ person_id: person.id, role: "Lead" }, { person_id: intern.id }, { person_id: draft.id }],
  };
  const project = await create("projects", projectFields, headers);
  await create("projects", { slug: "unpublished", title: "Unpublished work" }, headers);

  const brokenUpdate = await app.inject({
    method: "PUT", url: `/api/admin/projects/${project.id}`, headers,
    payload: { ...projectFields, title: "Partial update", contributors: [{ person_id: process.env.TEST_MONGO_URL ? "000000000000000000000001" : randomUUID() }] },
  });
  assert.equal(brokenUpdate.statusCode, 409, brokenUpdate.body);

  const snapshot = (await app.inject("/api/public/site")).json<PublicSite>();
  assert.equal(snapshot.latest_cohort_id, cohort.id);
  assert.deepEqual(snapshot.projects.map(({ title }) => title), ["Public work"]);
  assert.deepEqual(snapshot.contributors.map(({ person_id }) => person_id), [person.id, intern.id]);
  assert.deepEqual(snapshot.cohort_members.map(({ person_id }) => person_id), [intern.id]);
  assert.equal(snapshot.people.some(({ id }) => id === draft.id), false);
});

test("submit an application, keep the inbox private, and change its status", async () => {
  const headers = await session();
  const receipt = await app.inject({
    method: "POST", url: "/api/public/internship-applications",
    payload: {
      applicant_name: "Applicant", email: "student@example.com", school: "Example school",
      interest_area: "Development", notice_acknowledged: true,
    },
  });
  assert.equal(receipt.statusCode, 201, receipt.body);
  assert.deepEqual(receipt.json(), { received: true });
  assert.equal((await app.inject("/api/admin/internship-applications")).statusCode, 401);
  assert.equal((await app.inject("/api/public/site")).body.includes("student@example.com"), false);

  const inbox = await app.inject({ url: "/api/admin/internship-applications?status=received", headers });
  assert.equal(inbox.statusCode, 200, inbox.body);
  const [application] = inbox.json().items;
  assert.equal(application.privacy_notice_version, "test-v1");
  const url = `/api/admin/internship-applications/${application.id}`;
  const forged = await app.inject({
    method: "PATCH", url, headers: { ...headers, origin: "https://other.example" }, payload: { status: "reviewing" },
  });
  assert.equal(forged.statusCode, 403);
  const updated = await app.inject({ method: "PATCH", url, headers, payload: { status: "reviewing" } });
  assert.equal(updated.statusCode, 200, updated.body);
  assert.equal(updated.json().status, "reviewing");

  await app.inject({ method: "DELETE", url: "/api/admin/session", headers });
  assert.equal((await app.inject({ url: "/api/admin/internship-applications", headers })).statusCode, 401);
});

test("the company API publishes approved contact and English fields", async () => {
  const headers = await session();
  const company = {
    name: "บริษัทตัวอย่าง", summary: "ข้อมูลบริษัท", contact_email: "info@example.test",
    contact_phone: "02 123 4567", contact_address: "ที่อยู่ตัวอย่าง", contact_url: "https://example.test/contact",
    english: { name: "Example company", summary: "Company information", contact_address: "Example address" },
  };
  const result = await app.inject({ method: "POST", url: "/api/admin/company", headers, payload: company });
  assert.equal(result.statusCode, 201, result.body);
  const publicProfile = (await app.inject("/api/public/site")).json().company;
  assert.equal(publicProfile.contact_email, "info@example.test");
  assert.equal(publicProfile.english.contact_address, "Example address");
  const rejected = await app.inject({
    method: "PUT", url: "/api/admin/company", headers,
    payload: { ...company, english: { private_notes: "must never appear publicly" } },
  });
  assert.equal(rejected.statusCode, 400);
});

test("website content applies only known settings and preserves animated GIF bytes", async () => {
  const headers = await session();
  const path = "/api/admin/website-content";
  const media = "/api/public/website-content/media/hero-light-gif";
  const write = (key: string, payload: Record<string, unknown>) => app.inject({
    method: "PUT", url: `${path}/${key}`, headers, payload,
  });
  assert.equal((await app.inject(path)).statusCode, 401);
  const original = await app.inject(media);
  assert.equal(original.headers["content-type"], "image/gif");
  assert.equal((await sharp(original.rawPayload).metadata()).pages, 75);
  const caption = { th: "ดูผลงาน", en: "Browse work " };
  assert.equal((await write("not-a-slot", caption)).statusCode, 404);
  assert.equal((await write("story.start", caption)).statusCode, 200);
  assert.deepEqual((await app.inject("/api/public/site")).json().website_content.text["story.start"], caption);

  const pixels = Buffer.concat([Buffer.alloc(16, 220), Buffer.alloc(16, 70)]);
  const gif = await sharp(pixels, { raw: { width: 2, height: 4, channels: 4, pageHeight: 2 } }).gif().toBuffer();
  assert.equal((await write("hero-dark-still", { filename: "image.gif", data: gif.toString("base64") })).statusCode, 422);
  assert.equal((await write("hero-light-gif", { filename: "image.gif", data: gif.toString("base64") })).statusCode, 200);
  assert.deepEqual((await app.inject(media)).rawPayload, gif);
  const list = (await app.inject({ url: path, headers })).json();
  assert.equal(list.media.find((entry: { key: string }) => entry.key === "hero-light-gif").filename, "image.gif");
  assert.equal((await app.inject({ method: "DELETE", url: path + "/hero-light-gif", headers })).statusCode, 204);
  assert.deepEqual((await app.inject(media)).rawPayload, original.rawPayload);
});

test("website typography publishes independent heading and body settings per section", async () => {
  const headers = await session();
  const anonymous = { origin };
  const path = "/api/admin/website-content";
  const read = () => app.inject("/api/public/site").then(result => result.json().website_content.typography);
  const save = (section: string, payload: Record<string, unknown>, authorization: Record<string, string> = headers) =>
    app.inject({ method: "PUT", url: `${path}/typography/${section}`, headers: authorization, payload });
  const standard = { heading: { preset: null, font: null }, body: { preset: null, font: null } };
  const project = { heading: { preset: 4, font: "sarabun" }, body: { preset: 6, font: null } };
  const team = { heading: { preset: null, font: null }, body: { preset: null, font: "anuphan" } };

  const initial = (await app.inject({ url: path, headers })).json().typography;
  assert.equal(initial.presets.heading.length, 6);
  assert.equal(initial.presets.body.length, 6);
  assert.equal(Object.keys(initial.fonts).length, 6);
  assert.deepEqual(initial.sections.find((section: { key: string }) => section.key === "projects").settings, standard);
  assert.deepEqual(await read(), {});

  assert.equal((await save("projects", project, anonymous)).statusCode, 401);
  const reader = await session("typography-reader");
  const access = db.store.access;
  assert.equal(await access.saveRole(null, { department: "Typography", position: "Reader", grants: { "website-content": ["view"] } }), true);
  const role = (await access.roles()).find(role => role.department === "Typography" && role.position === "Reader");
  assert.ok(role);
  const { member } = (await app.inject({ url: "/api/admin/session", headers: reader })).json();
  assert.equal(await access.editMember("owner", member.id, { name: member.name, status: "approved", roleId: role.id }), true);
  assert.equal((await app.inject({ url: path, headers: reader })).statusCode, 200);
  assert.equal((await save("projects", project, reader)).statusCode, 403);

  assert.equal((await save("constructor", project)).statusCode, 404);
  assert.equal((await save("projects", { ...project, heading: { preset: 7, font: null } })).statusCode, 400);
  assert.equal((await save("projects", { ...project, body: { preset: 1, font: "arbitrary-css" } })).statusCode, 400);
  assert.equal((await save("projects", project)).statusCode, 200);
  assert.equal((await save("team", team)).statusCode, 200);
  assert.deepEqual(await read(), { projects: project, team });
  const reloaded = (await app.inject({ url: path, headers })).json().typography.sections;
  assert.deepEqual(reloaded.find((section: { key: string }) => section.key === "projects").settings, project);

  assert.equal((await save("projects", standard)).statusCode, 200);
  assert.deepEqual(await read(), { team });
  assert.equal((await save("team", standard)).statusCode, 200);
  assert.deepEqual(await read(), {});
});

test("services show publicly in display order only after publication", async () => {
  const headers = await session();
  const draft = await create("services", {
    name: "Hidden service", icon: "web", display_order: 0,
    english: { name: "Hidden English service" },
  }, headers);
  await create("services", { name: "API", icon: "integration", display_order: 2, published: true }, headers);
  const first = await create("services", {
    name: "เว็บไซต์", icon: "web", display_order: 1, published: true, english: { name: "Web development" },
  }, headers);
  const snapshot = (await app.inject("/api/public/site")).json<PublicSite>();
  assert.deepEqual(snapshot.services.map(({ name }) => name), ["เว็บไซต์", "API"]);
  assert.equal(snapshot.services[0].id, first.id);
  assert.equal(snapshot.services[0].english.name, "Web development");
  assert.equal(snapshot.services.some(({ id }) => id === draft.id), false);
});

test("new Google members wait for approval; permissions change on the existing session", async () => {
  const manager=await session(), employee=await session("editor");
  const send=(method:"GET"|"POST"|"PUT"|"DELETE",path:string,headers:typeof manager,payload?:Record<string,unknown>)=>app.inject({method,url:"/api/admin/"+path,headers,payload});
  assert.equal((await send("GET","session",employee)).json().member.status,"pending");
  assert.equal((await send("GET","projects",employee)).statusCode,403);
  assert.equal((await send("GET","roles",employee)).statusCode,403);
  assert.equal((await send("POST","roles",manager,{department:"Studio",position:"Editor",grants:{services:["view","create","edit","delete"]}})).statusCode,201);
  const role=(await send("GET","roles",manager)).json()[0],members=(await send("GET","members",manager)).json();
  const member=members.find((m:{email:string})=>m.email==="editor@example.test");
  assert.equal((await send("PUT","members/"+member.id,manager,{status:"approved",roleId:role.id})).statusCode,204);
  const item=await create("services",{name:"Removable"},employee);
  assert.equal((await send("PUT","services/"+item.id,employee,{name:"Changed"})).statusCode,200);
  assert.equal((await send("GET","people",employee)).statusCode,403);
  assert.equal((await send("DELETE","roles/"+role.id,manager)).statusCode,409);
  assert.equal((await send("PUT","roles/"+role.id,manager,{department:"Studio",position:"Editor",grants:{services:["view"]}})).statusCode,204);
  assert.equal((await send("DELETE","services/"+item.id,employee)).statusCode,403);
  assert.equal((await send("GET","services",employee)).statusCode,200);
  assert.equal((await send("DELETE","services/"+item.id,manager)).statusCode,204);
  assert.equal((await send("DELETE","members/owner",manager)).statusCode,400);
  assert.equal((await send("PUT","members/"+member.id,manager,{status:"suspended",roleId:null})).statusCode,204);
  assert.equal((await send("GET","services",employee)).statusCode,403);
  assert.equal((await send("DELETE","members/"+member.id,manager)).statusCode,204);
  assert.equal((await send("GET","session",employee)).statusCode,401);
  assert.equal((await send("DELETE","roles/"+role.id,manager)).statusCode,204);
});

test("department rank controls member editing and unlocking independently of list order", async () => {
  const ownerHeaders = await session();
  type Headers = typeof ownerHeaders;
  const send = (headers: Headers, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, payload?: Record<string, unknown>) =>
    app.inject({ method, url: "/api/admin/" + path, headers, payload });
  const roleFields = (department: string, position: string, rank?: number) => ({ department, position, rank, grants: {} });
  const team = "Hierarchy QA", other = "Another QA";
  for (const role of [roleFields(team, "Lead", 1), roleFields(team, "Deputy", 2), roleFields(team, "Staff"), roleFields(other, "Lead", 1)]) {
    assert.equal((await send(ownerHeaders, "POST", "roles", role)).statusCode, 201);
  }
  const roles = (await send(ownerHeaders, "GET", "roles")).json<{ id: string; department: string; position: string; rank: number }[]>();
  const assigned = (position: string, department = team) => roles.find(r => r.department === department && r.position === position)!;
  assert.equal(assigned("Staff").rank, 3);
  async function enroll(who: string, role: { id: string }, sortOrder: number) {
    const headers = await session(who);
    const id: string = (await send(headers, "GET", "session")).json().member.id;
    const payload = { roleId: role.id, status: "approved", sortOrder };
    assert.equal((await send(ownerHeaders, "PUT", "members/" + id, payload)).statusCode, 204);
    return { headers, id, payload };
  }
  const lead = await enroll("leadqa", assigned("Lead"), 30);
  const deputy = await enroll("deputyqa", assigned("Deputy"), 20);
  const peer = await enroll("peerqa", assigned("Deputy"), 21);
  const staff = await enroll("staffqa", assigned("Staff"), 1);
  const profile = async () => (await send(staff.headers, "GET", "session")).json();
  assert.deepEqual((await profile()).role, { id: staff.payload.roleId, department: team, position: "Staff", rank: 3 });
  const outsider = await enroll("outsiderqa", assigned("Lead", other), 1);
  const directory = async (headers: Headers) => (await send(headers, "GET", "members/directory")).json();
  const edit = (headers: Headers, target: typeof staff, changes: Record<string, unknown>) =>
    send(headers, "PUT", "members/" + target.id, { ...target.payload, ...changes });
  assert.deepEqual((await directory(deputy.headers)).members.map((m: { id: string }) => m.id), [staff.id, deputy.id, peer.id, lead.id]);
  assert.deepEqual((await directory(staff.headers)).members.map((m: { id: string }) => m.id), [staff.id]);
  assert.equal((await edit(lead.headers, deputy, { name: "Deputy QA" })).statusCode, 204);
  assert.equal((await edit(deputy.headers, peer, { name: "Peer QA" })).statusCode, 204);
  assert.equal((await edit(deputy.headers, lead, { status: "suspended" })).statusCode, 403);
  assert.equal((await edit(lead.headers, outsider, { status: "suspended" })).statusCode, 403);
  assert.equal((await edit(deputy.headers, staff, { roleId: assigned("Lead").id })).statusCode, 403);
  assert.equal((await edit(lead.headers, staff, { roleId: outsider.payload.roleId })).statusCode, 403);
  assert.equal((await edit(deputy.headers, deputy, { roleId: assigned("Lead").id })).statusCode, 403);
  assert.equal((await edit(staff.headers, peer, { sortOrder: 1 })).statusCode, 403);
  assert.equal((await send(staff.headers, "PATCH", "session/profile", { name: "My name" })).statusCode, 204);
  assert.equal((await send(staff.headers, "PATCH", "session/profile", { name: "X", roleId: assigned("Lead").id })).statusCode, 400);
  assert.equal((await send(staff.headers, "GET", "session")).json().member.name, "My name");
  assert.equal((await edit(lead.headers, staff, { status: "suspended" })).statusCode, 204);
  assert.equal((await profile()).role, null);
  assert.deepEqual((await profile()).grants, {});
  assert.equal((await send(staff.headers, "GET", "members/directory")).statusCode, 403);
  assert.equal((await send(staff.headers, "PATCH", "session/profile", { name: "X" })).statusCode, 403);
  assert.equal((await edit(deputy.headers, staff, { sortOrder: 31 })).statusCode, 204);
  assert.equal((await directory(staff.headers)).members[0].sortOrder, 31);
  assert.equal((await send(lead.headers, "DELETE", "members/" + staff.id)).statusCode, 403);
  assert.equal((await send(deputy.headers, "GET", "roles")).statusCode, 403);
  assert.equal((await send(ownerHeaders, "PUT", "roles/" + assigned("Deputy").id, roleFields(team, "Deputy"))).statusCode, 204);
  assert.equal((await send(deputy.headers, "GET", "session")).json().rank, 2);
  assert.equal((await edit(ownerHeaders, deputy, { roleId: assigned("Staff").id })).statusCode, 204);
  assert.equal((await edit(deputy.headers, staff, { status: "suspended" })).statusCode, 403);
});

test("a Google callback without its browser flow never opens a session",async()=>{
  const result=await app.inject("/api/admin/auth/google/callback?state="+ "x".repeat(43)+"&code=test");
  assert.equal(result.headers.location,origin+"/?login=retry");
  assert.equal(result.cookies.some(c=>c.name==="company_session"),false);
});

test("deleting network nodes removes related edges and preserves other nodes",async()=>{
  const headers=await session();
  const source=await create("network-nodes",{name:"Source",published:true},headers);
  const target=await create("network-nodes",{name:"Target",published:true},headers);
  const payload={source_id:source.id,target_id:target.id,label:"Connection"};
  const edge=await app.inject({method:"POST",url:"/api/admin/network-edges",headers,payload});
  assert.equal(edge.statusCode,201,edge.body);
  assert.equal((await app.inject({method:"PUT",url:"/api/admin/network-edges",headers,payload:{...payload,label:"Edited"}})).statusCode,200);
  assert.equal((await app.inject({method:"DELETE",url:"/api/admin/network-nodes/"+source.id,headers})).statusCode,204);
  const snapshot=(await app.inject("/api/public/site")).json();
  assert.equal(snapshot.network_edges.length,0);
  assert.ok(snapshot.network_nodes.some((n:{id:string})=>n.id===target.id));
});

test("email registration, Google linking, one-use recovery and session revocation share one member",async()=>{
  const email="staff@example.test", initial="example-password-for-first-login", replacement="example-password-after-recovery";
  const post=(path:string,payload:Record<string,unknown>)=>app.inject({method:"POST",url:"/api/admin/auth/"+path,headers:{origin},payload});
  const token=()=>new URLSearchParams(new URL(delivered.get(email)!).hash.slice(1)).get("account_token");
  assert.equal((await post("register",{email})).statusCode,202);
  assert.equal(await db.store.access.credential(email),null);
  let challengeToken=token();
  assert.equal((await post("confirm",{token:challengeToken,password:initial})).statusCode,204);
  assert.equal((await post("confirm",{token:challengeToken,password:replacement})).statusCode,400);
  const login=await post("password",{email,password:initial});
  assert.equal(login.statusCode,204);
  const headers={origin,cookie:login.cookies[0].name+"="+login.cookies[0].value};
  const pending=(await app.inject({url:"/api/admin/session",headers})).json().member;
  assert.equal(pending.status,"pending");assert.equal(pending.passwordHash,undefined);
  assert.equal((await app.inject({url:"/api/admin/services",headers})).statusCode,403);
  const googleHeaders=await session("staff");
  assert.equal((await app.inject({url:"/api/admin/session",headers:googleHeaders})).json().member.id,pending.id);
  assert.equal((await post("reset",{email:"unregistered@example.test"})).statusCode,202);
  assert.equal(delivered.has("unregistered@example.test"),false);
  assert.equal((await post("reset",{email})).statusCode,202);
  challengeToken=token();
  const again=await post("reset",{email});assert.equal(again.statusCode,202);assert.equal(token(),challengeToken);
  assert.equal((await post("confirm",{token:challengeToken,password:replacement})).statusCode,204);
  for(const h of [headers,googleHeaders])assert.equal((await app.inject({url:"/api/admin/session",headers:h})).statusCode,401);
  assert.equal((await post("password",{email,password:initial})).statusCode,401);
  assert.equal((await post("password",{email,password:replacement})).statusCode,204);
  assert.equal((await post("confirm",{token:challengeToken,password:initial})).statusCode,400);
});

test("adding an admin reports mail acceptance and allows recovery after an SMTP failure", async () => {
  const root = await session();
  const email = "new-admin@example.test";
  const failedEmail = "invite-retry@example.test";
  const add = (email: string) =>
    app.inject({ method: "POST", url: "/api/admin/members", headers: root, payload: { email } });
  const signIn = (email: string, password: string) =>
    app.inject({
      method: "POST",
      url: "/api/admin/auth/password",
      headers: { origin },
      remoteAddress: "127.0.0.12",
      payload: { email, password },
    });

  const created = await add(email);
  assert.equal(created.statusCode, 201);
  assert.deepEqual(created.json(), { created: true, emailAccepted: true });
  const initialPassword = temporaryDelivered.get(email);
  assert.ok(initialPassword);
  assert.equal((await add(email)).statusCode, 409);
  assert.equal(temporaryDelivered.get(email), initialPassword);
  assert.equal((await signIn(email, initialPassword)).statusCode, 204);

  failTemporaryFor.add(failedEmail);
  try {
    const failed = await add(failedEmail);
    assert.equal(failed.statusCode, 201);
    assert.deepEqual(failed.json(), { created: true, emailAccepted: false });
    assert.equal(temporaryDelivered.has(failedEmail), false);
    const member = await db.store.access.credential(failedEmail);
    assert.ok(member);
    assert.equal(member.passwordHash, null);
  } finally {
    failTemporaryFor.delete(failedEmail);
  }
  const retryMember = await db.store.access.credential(failedEmail);
  assert.ok(retryMember);
  const retry = await app.inject({
    method: "POST",
    url: `/api/admin/members/${retryMember.id}/reset-password`,
    headers: root,
  });
  assert.equal(retry.statusCode, 202);
  const newPassword = temporaryDelivered.get(failedEmail);
  assert.ok(newPassword);
  assert.equal((await signIn(failedEmail, newPassword)).statusCode, 204);
});

test("root admins can reset an employee by email, while profiles require an OTP", async () => {
  const ownerHeaders = await session();
  const roleName = "Security QA " + randomUUID().slice(0, 6);
  await db.store.access.saveRole(null, {
    department: roleName,
    position: "Employee",
    rank: 3,
    grants: {},
  });
  const roleId = (await db.store.access.roles()).find(role => role.department === roleName)?.id;
  assert.ok(roleId);
  async function approved(who: string) {
    const headers = await session(who);
    const members = (await app.inject({ url: "/api/admin/members", headers: ownerHeaders })).json<{ id: string; email: string }[]>();
    const member = members.find(item => item.email === who + "@example.test");
    assert.ok(member);
    const result = await app.inject({
      method: "PUT",
      url: "/api/admin/members/" + member.id,
      headers: ownerHeaders,
      payload: { name: who, roleId, status: "approved", sortOrder: null },
    });
    assert.equal(result.statusCode, 204, result.body);
    return { headers, id: member.id, email: member.email };
  }

  const resetTarget = await approved("reset-target");
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/admin/members/" + resetTarget.id + "/reset-password",
        headers: resetTarget.headers,
      })
    ).statusCode,
    403,
  );
  const reset = await app.inject({
    method: "POST",
    url: "/api/admin/members/" + resetTarget.id + "/reset-password",
    headers: ownerHeaders,
  });
  assert.equal(reset.statusCode, 202, reset.body);
  assert.deepEqual(reset.json(), { sent: true });
  assert.equal((await app.inject({ url: "/api/admin/session", headers: resetTarget.headers })).statusCode, 401);
  const temporary = temporaryDelivered.get(resetTarget.email);
  assert.ok(temporary);
  const login = await app.inject({
    method: "POST",
    url: "/api/admin/auth/password",
    headers: { origin },
    payload: { email: resetTarget.email, password: temporary },
  });
  assert.equal(login.statusCode, 204, login.body);

  const profileTarget = await approved("otp-target");
  const otpRequest = await app.inject({
    method: "POST",
    url: "/api/admin/session/password-otp",
    headers: profileTarget.headers,
  });
  assert.equal(otpRequest.statusCode, 202, otpRequest.body);
  const code = otpDelivered.get(profileTarget.email);
  assert.ok(code);
  const wrong = code === "000000" ? "999999" : "000000";
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/admin/session/password-confirm",
        headers: profileTarget.headers,
        payload: { otp: wrong, password: "profile-password-123" },
      })
    ).statusCode,
    400,
  );
  const confirmed = await app.inject({
    method: "POST",
    url: "/api/admin/session/password-confirm",
    headers: profileTarget.headers,
    payload: { otp: code, password: "profile-password-123" },
  });
  assert.equal(confirmed.statusCode, 204, confirmed.body);
  assert.equal((await app.inject({ url: "/api/admin/session", headers: profileTarget.headers })).statusCode, 401);
  const profileLogin = await app.inject({
    method: "POST",
    url: "/api/admin/auth/password",
    headers: { origin },
    payload: { email: profileTarget.email, password: "profile-password-123" },
  });
  assert.equal(profileLogin.statusCode, 204, profileLogin.body);
  failTemporaryFor.add(profileTarget.email);
  const failedReset = await app.inject({
    method: "POST",
    url: "/api/admin/members/" + profileTarget.id + "/reset-password",
    headers: ownerHeaders,
  });
  assert.equal(failedReset.statusCode, 503, failedReset.body);
  const restoredLogin = await app.inject({
    method: "POST",
    url: "/api/admin/auth/password",
    headers: { origin },
    payload: { email: profileTarget.email, password: "profile-password-123" },
  });
  assert.equal(restoredLogin.statusCode, 204, restoredLogin.body);
  failTemporaryFor.delete(profileTarget.email);
});

test("project images and ordered content follow draft, edit, rollback, publication and deletion", async () => {
  const headers = await session();
  const png = (await sharp({ create: { width: 2, height: 2, channels: 3, background: "#166591" } }).png().toBuffer()).toString("base64");
  const imageId = randomUUID();
  const image = "/api/public/project-images/" + imageId;
  const preview = "/api/admin/projects/images/" + imageId;
  const base = { slug: "gallery-" + imageId, title: "Gallery", description: "Existing copy", cover_url: image };
  const blocks = [{ type: "text", text: "หนึ่ง", text_en: "One" }, { type: "image", url: image, alt: "ภาพ", alt_en: "Image" }];
  const { id } = await create("projects", { ...base, content_blocks: blocks, image_uploads: [{ id: imageId, data: png }] }, headers);
  const url = "/api/admin/projects/" + id;
  const edit = (payload: Record<string, unknown>) => app.inject({ url, method: "PUT", headers, payload });
  const get = () => app.inject({ url: "/api/public/site" }).then(r => r.json().projects.find((p: { id: string }) => p.id === id));
  assert.equal(await get(), undefined);
  assert.equal((await app.inject(image)).statusCode, 404);
  assert.equal((await app.inject(preview)).statusCode, 401);
  const draft = await app.inject({ url: preview, headers });
  assert.equal(draft.statusCode, 200);
  assert.equal(draft.headers["content-type"], "image/webp");
  assert.equal(draft.rawPayload.toString("ascii", 8, 12), "WEBP");
  // Old editors omit blocks. Saving scalar fields must retain the gallery.
  assert.equal((await edit({ ...base, published: true })).statusCode, 200);
  assert.deepEqual((await get()).content_blocks, blocks);
  assert.equal((await app.inject(image)).statusCode, 200);
  assert.equal((await app.inject({ url: "/api/admin/projects", method: "POST", headers, payload: { ...base, slug: "other-" + imageId } })).statusCode, 409);
  const invalid = await edit({ ...base, content_blocks: [], image_uploads: [{ id: imageId, data: "YmFk" }] });
  assert.equal(invalid.statusCode, 422);
  const missing = await edit({ ...base, content_blocks: [], cover_url: "/api/public/project-images/" + randomUUID() });
  assert.equal(missing.statusCode, 409);
  assert.deepEqual((await get()).content_blocks, blocks);
  assert.equal((await edit({ ...base, published: true, cover_url: null, content_blocks: blocks.slice(1) })).statusCode, 200);
  assert.equal((await app.inject(image)).statusCode, 200);
  assert.equal((await edit({ ...base, published: true, cover_url: null, content_blocks: [] })).statusCode, 200);
  assert.deepEqual((await get()).content_blocks, []);
  assert.equal((await app.inject({ url: preview, headers })).statusCode, 404);
  assert.equal((await app.inject(image)).statusCode, 404);
  assert.equal((await edit({ ...base, published: true, image_uploads: [{ id: imageId, data: png }] })).statusCode, 200);
  assert.equal((await app.inject({ method: "DELETE", url, headers })).statusCode, 204);
  assert.equal((await app.inject({ url: preview, headers })).statusCode, 404);
});

test("ME Resource keeps draft images private and rolls back incomplete replacements", async t => {
  const headers = await session();
  const files = new Map<string, Uint8Array>();
  const uploaded: { id: string; projectId: string; field: string }[] = [];
  let rejectCover = false;
  let reads = 0;
  const resource = resourceImages({ ME_RESOURCE_PROJECT_CODE: "photo-fixture", ME_RESOURCE_API_KEY: "server-fixture" }, async (url, options) => {
    const target = new URL(String(url));
    assert.equal(target.origin, "https://resource.me-prompt-technology.com");
    const auth = new Headers(options?.headers);
    assert.equal(auth.get("x-api-key"), "server-fixture");
    assert.equal(auth.get("x-project-code"), "PHOTO-FIXTURE");
    if (options?.method === "POST") {
      assert.equal(target.pathname, "/api/v1/files/upload");
      const form = options.body as FormData;
      const field = String(form.get("fieldName"));
      assert.equal(form.get("modelName"), "Project");
      assert.equal(form.get("visibility"), "PRIVATE");
      assert.equal(form.get("projectCode"), "PHOTO-FIXTURE");
      assert.match(auth.get("x-request-id")!, /^[a-f0-9-]{36}$/);
      if (field === "cover_url" && rejectCover) return new Response(null, { status: 422 });
      const file = form.get("file") as File;
      const data = new Uint8Array(await file.arrayBuffer());
      assert.equal((await sharp(data).metadata()).format, "webp");
      const id = (uploaded.length + 1).toString(16).padStart(24, "0");
      files.set(id, data);
      uploaded.push({ id, projectId: String(form.get("recordId")), field });
      return Response.json({ file: { id, mimeType: file.type, visibility: "PRIVATE", storageProvider: "CLOUDFLARE_R2" } }, { status: 201 });
    }
    const parts = target.pathname.split("/");
    const file = parts[4];
    if (options?.method === "DELETE") {
      assert.equal(files.delete(file), true);
      return Response.json({ success: true, data: { status: "DELETED" } });
    }
    assert.equal(parts[5], "content");
    reads++;
    return new Response(new Uint8Array(files.get(file)!), { headers: { "content-type": "image/webp" } });
  });
  const api = await buildApp({ store: db.store, google, owner, origin, resource });
  t.after(() => api.close());
  const png = (await sharp({ create: { width: 12, height: 8, channels: 3, background: "#166591" } }).png().toBuffer()).toString("base64");
  const prepare = () => {
    const id = randomUUID();
    return { id, url: "/api/public/project-images/" + id, data: png };
  };
  const cover = prepare(), body = prepare();
  const asUpload = ({ id, data }: ReturnType<typeof prepare>) => ({ id, data });
  const block = (url: string) => ({ type: "image", url, alt: "ภาพตัวอย่าง", alt_en: "" });
  const input = { slug: "resource-gallery", title: "Resource gallery", cover_url: cover.url, content_blocks: [block(body.url)] };
  const payload = { ...input, image_uploads: [asUpload(cover), asUpload(body)] };
  const createUrl = "/api/admin/projects";
  assert.equal((await api.inject({ method: "POST", url: createUrl, headers: { origin }, payload })).statusCode, 401);
  assert.equal(uploaded.length, 0);
  const created = await api.inject({ method: "POST", url: createUrl, headers, payload });
  assert.equal(created.statusCode, 201, created.body);
  const { id: projectId } = created.json();
  assert.deepEqual(new Set(uploaded.map(file => file.field)), new Set(["cover_url", "content_blocks." + body.id]));
  assert.ok(uploaded.every(file => file.projectId === projectId));
  assert.equal((await db.store.projectImage(cover.id, false))?.data, null);
  const previewUrl = "/api/admin/projects/images/" + cover.id;
  assert.equal((await api.inject(cover.url)).statusCode, 404);
  assert.equal((await api.inject(previewUrl)).statusCode, 401);
  assert.equal(reads, 0);
  const preview = await api.inject({ url: previewUrl, headers });
  assert.equal(preview.statusCode, 200);
  assert.equal((await sharp(preview.rawPayload).metadata()).width, 12);
  const edit = (payload: object) => api.inject({ url: createUrl + "/" + projectId, method: "PUT", headers, payload });
  assert.equal((await edit({ ...input, published: true })).statusCode, 200);
  assert.equal((await api.inject(cover.url)).statusCode, 200);
  assert.equal((await api.inject(body.url)).statusCode, 200);
  assert.equal(reads, 2);

  const newCover = prepare(), newBody = prepare();
  rejectCover = true;
  const rejected = await edit({ ...input, cover_url: newCover.url, content_blocks: [block(newBody.url)], image_uploads: [asUpload(newCover), asUpload(newBody)] });
  assert.equal(rejected.statusCode, 422, rejected.body);
  assert.equal(files.size, 2);
  assert.equal((await api.inject(cover.url)).statusCode, 200);

  rejectCover = false;
  const conflict = await api.inject({ method: "POST", url: createUrl, headers, payload: {
    ...input, cover_url: newCover.url, content_blocks: [], image_uploads: [asUpload(newCover)],
  } });
  assert.equal(conflict.statusCode, 409, conflict.body);
  assert.equal(files.size, 2);
  assert.equal((await edit({ ...input, published: false })).statusCode, 200);
  assert.equal((await api.inject(cover.url)).statusCode, 404);
  assert.equal((await api.inject({ url: previewUrl, headers })).statusCode, 200);
});
