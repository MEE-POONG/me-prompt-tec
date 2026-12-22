import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { buildApp } from "../apps/api/app.ts";
import { openStore } from "../apps/api/config.ts";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

// Reuse the admin checkout’s Vite. The API below always uses a fresh in-memory store.
const adminRequire = createRequire(new URL("../../me-prompt-tec-b/package.json", import.meta.url));
const { preview } = await import(pathToFileURL(adminRequire.resolve("vite")).href);

const output = resolve("output/playwright");
await mkdir(output, {recursive:true});
const origin = "http://127.0.0.1:4328";
const owner = "admin@example.test";
const password = randomUUID();
const mail = new Map();
const otpMail = new Map();
const temporaryMail = new Map();
const db = await openStore(undefined, "memory://");
const app = await buildApp({
  store:db.store, owner, origin,
  google:{start(){throw Error("Google disabled during test")},exchange(){throw Error("Google disabled during test")}},
  mailer:{
    async send(email, purpose, url) {mail.set(email,new URLSearchParams(new URL(url).hash.slice(1)).get("account_token"))},
    async sendOtp(email, code) {otpMail.set(email, code)},
    async sendTemporaryPassword(email, value) {temporaryMail.set(email, value)},
  },
});
let server, browser;
const errors = [];
const api = async (path, payload) => app.inject({url:"/api/admin/auth/"+path, method:"POST",payload,headers:{origin}});
const admin = db.store.access;
async function prepare(email, name, position) {
  assert.equal((await api("register",{email})).statusCode,202);
  assert.equal((await api("confirm",{token:mail.get(email),password})).statusCode,204);
  const {id}=await admin.credential(email);
  if(position) {
    const role=(await admin.roles()).find(r=>r.position===position);
    await admin.editMember("owner",id,{name,roleId:role.id,status:"approved"});
  } else if(email===owner) await admin.editProfile(id,name);
}
const all=["view","create","edit","delete"];
const design={company:all.slice(0,3),projects:all,people:["view"],services:all.slice(0,2)};
const widths=[320,360,390,430,640,760,768,820,1000,1024,1180,1280,1536,1920];
const resize = (page,width) => page.setViewportSize({width,height:width===1536?1024:width===390?844:850});
async function sizeCheck(page,title) {
  for(const width of widths){
    await resize(page,width);
    const bad=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll(".profile-grid,.matrix,.table-shell,.editor-fields,.toolbar,.sidebar,.login,.drawer,.profile-card,.profile-name,.job-list")].filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth,el.clientWidth]));
    assert.deepEqual(bad,[],title+" overflow "+width+" "+JSON.stringify(bad));
  }
  await resize(page,1536);
  console.log(title, "fits",widths.length,"viewports");
}
const button=(p,name)=>p.getByRole("button",{name,exact:true});
const link=(p,name)=>p.getByRole("link",{name,exact:true});
async function shot(p,name){
  await p.evaluate(()=>document.fonts.ready);
  await p.screenshot({path:output+"/"+name+".png",fullPage:true,animations:"disabled"});
}
async function login(email) {
  const p=await browser.newPage({viewport:{width:1536,height:1024},locale:"th-TH"});
  p.setDefaultTimeout(6500);
  p.on("pageerror",e=>errors.push(e.message));
  await p.goto(origin+"/#/profile");
  await p.getByLabel("อีเมล",{exact:true}).waitFor();
  if(email===owner){
    await sizeCheck(p,"login");
    await resize(p,390); await shot(p,"login"); await resize(p,1536);
  }
  await p.getByLabel("อีเมล",{exact:true}).fill(email);
  await p.getByLabel("รหัสผ่าน",{exact:true}).fill(password);
  await button(p,"เข้าสู่ระบบด้วยรหัสผ่าน").click();
  await button(p,"แก้ไขโปรไฟล์").waitFor();
  return p;
}
try {
  process.env.COMPANY_API_ORIGIN=await app.listen({host:"127.0.0.1",port:0});
  server=await preview({root:resolve("../me-prompt-tec-b"),build:{outDir:resolve(process.env.ADMIN_DIST??"../me-prompt-tec-b/dist")},preview:{host:"127.0.0.1",port:4328,strictPort:true}});
  for (const [department,position,rank,grants] of [
    ["ออกแบบ","Product Designer",1,design],["ออกแบบ","UX Writer",2,{company:["view"],projects:all,services:["view"]}],
    ["การตลาด","Content Editor",3,{company:["view"],services:["view"],people:["view"],projects:all}],
    ["พัฒนา","Frontend Developer",2,{...design,partners:["view"]}],["พัฒนา","Backend Developer",3,{services:["view"]}]
  ]) await admin.saveRole(null,{department,position,rank,grants});
  await prepare(owner,"กานต์ ศิริกุล");
  await prepare("pim@example.com","พิมพ์ชนก ใจดี","Product Designer");
  await prepare("kao@example.test","ก้าว นพคุณ","UX Writer");
  await prepare("noon@example.test","นุ่น สุขใจ","Content Editor");
  await prepare("otp@example.test","OTP ทดสอบ","Backend Developer");
  await prepare("join@example.test","สมาชิกใหม่");
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??"chrome",headless:true});
  const root=await login(owner);
  await root.getByText("ทุกแผนก",{exact:true}).waitFor();
  await sizeCheck(root,"root profile");
  await shot(root,"root");
  const lead=await login("pim@example.com");
  await lead.getByText("Product Designer").waitFor();
  await lead.locator(".profile-identity").getByText("พจ",{exact:true}).waitFor();
  await sizeCheck(lead,"profile");
  await shot(lead,"profile");
  await resize(lead,390); await shot(lead,"profile-mobile");
  await button(lead,"เปิดเมนู").click();
  await lead.getByRole("dialog").waitFor(); await shot(lead,"menu-mobile");
  await lead.keyboard.press("Escape"); await lead.getByRole("dialog").waitFor({state:"hidden"});
  await button(lead,"แก้ไขโปรไฟล์").click();
  await lead.getByLabel("ชื่อที่แสดง").fill("พิมพ์ชนก ทดสอบ");
  await button(lead,"บันทึกการเปลี่ยนแปลง").click();
  await lead.getByText("บันทึกโปรไฟล์แล้ว").waitFor();
  await lead.reload(); await lead.getByRole("heading",{name:"พิมพ์ชนก ทดสอบ"}).waitFor();
  await button(lead,"เปิดเมนู").click();
  assert.equal(await link(lead,"แผนกและตำแหน่ง").count(),0);
  await link(lead,"สมาชิกในแผนก").click();
  await lead.getByText("kao@example.test").waitFor();
  assert.equal(await lead.getByText("noon@example.test").count(),0);
  await shot(lead,"department-mobile");
  console.log("profile persisted and manager scoped");
  const otpPage=await login("otp@example.test");
  await otpPage.locator(".profile-actions").getByRole("button",{name:"เปลี่ยนรหัสผ่าน",exact:true}).click();
  const passwordDrawer=otpPage.getByRole("dialog");
  await passwordDrawer.getByRole("button",{name:"ส่งรหัส OTP",exact:true}).click();
  await passwordDrawer.locator("#profile-otp").fill(otpMail.get("otp@example.test"));
  await passwordDrawer.locator("#profile-new-password").fill("profile-otp-pass-123");
  await passwordDrawer.locator("#profile-repeat-password").fill("profile-otp-pass-123");
  await passwordDrawer.getByRole("button",{name:"ยืนยันและเปลี่ยนรหัสผ่าน",exact:true}).click();
  await otpPage.getByLabel("อีเมล",{exact:true}).waitFor();
  await otpPage.close();
  console.log("profile OTP reset OK");
  await link(root,"แผนกและตำแหน่ง").click();
  await button(root,"ดูสิทธิ์ พัฒนา Frontend Developer").click();
  await shot(root,"roles");await resize(root,390);await shot(root,"roles-mobile");
  await sizeCheck(root,"roles");
  await button(root,"เพิ่มตำแหน่ง").click();
  const drawer = root.getByRole("dialog");
  await drawer.getByLabel("แผนก",{exact:true}).fill("ทดสอบ");
  await drawer.getByLabel("ตำแหน่ง",{exact:true}).fill("ผู้ตรวจสอบ");
  await drawer.getByLabel("แก้ไข ผลงาน",{exact:true}).check();
  assert.equal(await drawer.getByLabel("ดู ผลงาน",{exact:true}).isChecked(),true);
  await drawer.getByLabel("ดู ผลงาน",{exact:true}).uncheck();
  assert.equal(await drawer.getByLabel("แก้ไข ผลงาน",{exact:true}).isChecked(),false);
  await drawer.getByLabel("ดู บริการ",{exact:true}).check();
  await sizeCheck(root,"role editor");
  await resize(root,320);await shot(root,"role-editor-mobile");
  await button(root,"ยืนยันบันทึก").click();
  await drawer.waitFor({state:"hidden"});
  await root.getByText("ผู้ตรวจสอบ",{exact:true}).waitFor();
  await resize(root,1536);
  await link(root,"รายชื่อแอดมิน").click();
  await root.getByText("join@example.test",{exact:true}).waitFor();
  await root.getByRole("searchbox").fill("ไม่มีชื่อในระบบ");
  await root.getByText("ไม่พบสมาชิกที่ตรงกับตัวกรอง").waitFor();
  await root.getByRole("searchbox").fill("");
  await shot(root,"members");await sizeCheck(root,"members");
  await button(root,"เพิ่มแอดมิน").click();
  await drawer.getByLabel("อีเมลสมาชิก").fill("new-admin@example.test");
  await drawer.getByRole("button",{name:"เพิ่มและส่งอีเมล",exact:true}).click();
  await root.getByRole("status").filter({hasText:"เซิร์ฟเวอร์อีเมลรับข้อความสำหรับ new-admin@example.test"}).waitFor();
  await root.getByText("new-admin@example.test",{exact:true}).waitFor();
  assert.ok(temporaryMail.get("new-admin@example.test"));
  await root.getByRole("combobox",{name:"กรองสถานะ"}).selectOption("");
  const otpRow=root.locator("tr").filter({hasText:"otp@example.test"});
  await otpRow.getByRole("button",{name:"รีรหัส",exact:true}).click();
  await root.getByRole("dialog").getByRole("button",{name:"ส่งรหัสผ่านสุ่มทางอีเมล",exact:true}).click();
  await root.getByRole("status").filter({hasText:"เซิร์ฟเวอร์อีเมลรับข้อความสำหรับ otp@example.test"}).waitFor();
  assert.ok(temporaryMail.get("otp@example.test"));
  const noonRow=root.locator("tr").filter({hasText:"noon@example.test"});
  await noonRow.getByRole("button",{name:"ระงับ",exact:true}).click();
  await root.getByRole("dialog").getByRole("button",{name:"ระงับบัญชี",exact:true}).click();
  await root.getByText("ระงับบัญชี noon@example.test แล้ว",{exact:true}).waitFor();
  console.log("admin reset and suspend OK");
  await root.getByRole("row").filter({hasText:"join@example.test"}).getByRole("button",{name:"พิจารณา",exact:true}).click();
  const department = drawer.getByRole("combobox",{name:"แผนก",exact:true});
  const role = drawer.getByRole("combobox",{name:"ตำแหน่ง",exact:true});
  await department.selectOption({label:"ออกแบบ"});
  await role.selectOption({index:1});
  await department.selectOption({label:"ทดสอบ"});
  assert.equal(await role.inputValue(),"");
  await role.selectOption({index:1});
  await drawer.getByRole("combobox",{name:"สถานะ",exact:true}).selectOption("approved");
  await drawer.getByLabel("ชื่อที่แสดง").fill("สายฝน สายชล");
  await button(root,"ยืนยันบันทึก").click();
  await drawer.waitFor({state:"hidden"});
  await root.getByText("สายฝน สายชล").waitFor();
  const staff=await login("join@example.test");
  await staff.getByText("ผู้ตรวจสอบ",{exact:true}).waitFor();
  assert.equal(await staff.getByRole("navigation").getByRole("link").count(),2);
  await link(staff,"บริการ").click();
  await staff.getByText("ยังไม่มีรายการ").waitFor();
  assert.equal(await button(staff,"เพิ่มบริการ").count(),0);
  console.log("role selection, approval, staff access OK");
  await link(root,"แผนกและตำแหน่ง").click();
  await button(root,"แก้ไข ทดสอบ ผู้ตรวจสอบ").click();
  await drawer.getByLabel("ดู บริการ",{exact:true}).uncheck();
  await drawer.getByLabel("ดู ผลงาน",{exact:true}).check();
  await button(root,"ยืนยันบันทึก").click();
  await drawer.waitFor({state:"hidden"});
  await staff.reload();
  await link(staff,"ผลงาน").waitFor();
  assert.equal(await link(staff,"บริการ").count(),0);
  await staff.getByRole("heading",{name:"โปรไฟล์ของฉัน",exact:true}).waitFor();
  console.log("permissions refreshed on same session");
  for(const width of [390,1536]){
    await resize(root,width);
    if(width===390) await button(root,"เปิดเมนู").click();
    let first=true;
    await root.route("**/api/admin/projects",async route=>{
      await new Promise(done=>setTimeout(done,550));
      if(first){first=false;await route.fulfill({status:500,body:"{}"});}
      else await route.continue();
    });
    await link(root,"ผลงาน").click();
    await root.getByRole("status").waitFor();
    const initialY=(await root.getByRole("status").boundingBox()).y;
    await shot(root,"loading-"+width);
    await button(root,"ลองอีกครั้ง").click();
    await root.getByText("ยังไม่มีรายการ").waitFor();
    const finalY=(await root.getByText("ยังไม่มีรายการ").boundingBox()).y;
    assert(Math.abs(initialY-finalY)<2, "page moved after data loaded at "+width);
    await root.unroute("**/api/admin/projects");
    if(width===390) await button(root,"เปิดเมนู").click();
    await link(root,"โปรไฟล์ของฉัน").click();
  }
  for(const name of ["ข้อมูลบริษัท","ผลงาน","ทีมงาน","รุ่นฝึกงาน","พันธมิตร","บริการ","โครงข่าย","ใบสมัครฝึกงาน"]){
    await link(root,name).click();
    await root.getByRole("heading",{name,exact:true}).waitFor();
    await root.locator(".empty").first().waitFor();
    assert.equal(await root.getByRole("alert").count(),0);
    for(const width of [320,768,1536]){
      await resize(root,width);
      assert.equal(await root.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,name+" "+width);
    }
  }
  console.log("all eight content pages responsive on empty store");
  await button(root,"ออกจากระบบ").click(); await button(root,"เข้าสู่ระบบด้วยรหัสผ่าน").waitFor();
  assert.deepEqual(errors,[]);
  console.log("loading, error retry, empty and logout OK");
} finally {
  await browser?.close();
  await server?.close();
  await app.close();
  await db.close();
}
