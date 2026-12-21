# เว็บไซต์ผลงานบริษัท ME PROMPT TEC

Next.js อยู่ใน `apps/site` ส่วน Fastify API อยู่ใน `apps/api` และหลังบ้าน Vite/React อยู่ใน `../me-prompt-tec-b` ใช้ Node.js 24 ขึ้นไป

## ตั้งค่า Google และ MongoDB

API อ่าน env ตามลำดับความสำคัญจาก environment ของโปรเซส, `.env` ที่รากโปรเจกต์นี้ และ `../me-prompt-tec-b/.env` ใช้ไฟล์จริงเพียงแห่งเดียวได้ ตัวอย่างใน `.env.example`

- `AUTH_GOOGLE_ID` และ `AUTH_GOOGLE_SECRET` เป็น OAuth client ประเภท Web application
- `ADMIN_ORIGIN` คือ origin ของหลังบ้าน ในเครื่องใช้ `http://127.0.0.1:4318` เพิ่ม `http://127.0.0.1:4318/api/admin/auth/google/callback` เป็น Authorized redirect URI ของ Google OAuth client ตอน deploy ให้ใช้โดเมน HTTPS จริงและ path เดิม
- `ADMIN_EMAIL` คืออีเมล Google ของแอดมินสูงสุด ระบบผูกบัญชีนี้กับ Google subject เมื่อเข้าใช้ครั้งแรก หรือยืนยันสิทธิ์ในกล่องอีเมลนี้ผ่านลิงก์สมัครสมาชิกเพื่อใช้รหัสผ่าน หากใช้บัญชีที่ Google ไม่ได้ดูแลโดเมนอีเมล ให้กำหนด `ADMIN_GOOGLE_SUB` เป็น subject ของเจ้าของที่ตรวจสอบแล้วด้วย
- `DATABASE_URL` ใช้ MongoDB replica set หรือ Atlas เมื่อใช้ MongoDB ระบบอ่านและเขียนผ่าน Prisma รวมถึงข้อมูลเว็บไซต์ ความสัมพันธ์ ใบสมัคร เซสชัน สมาชิก และสิทธิ์
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` ใช้ส่งอีเมลยืนยัน กู้รหัสผ่าน OTP และรหัสผ่านชั่วคราว เลือก `SMTP_FROM_EMAIL` หากผู้ส่งต่างจาก SMTP_USER และ `SMTP_FROM_NAME` สำหรับชื่อผู้ส่ง ลิงก์ใช้ครั้งเดียวภายใน 30 นาที การตั้งรหัสผ่านใหม่จะออกจากระบบทุกอุปกรณ์ ใช้เมนู **ลืมรหัสผ่าน** บนหน้าเข้าสู่ระบบได้แม้สมัครด้วย Google มาก่อน
- `APPLICATION_NOTICE_VERSION` ใช้เปิดรับใบสมัครเมื่อยืนยันข้อความประกาศเรื่องข้อมูลส่วนบุคคลแล้ว
- production ตั้ง `NODE_ENV=production` และใช้ HTTPS หากมี reverse proxy ตั้ง `TRUSTED_PROXY` เป็น IP/CIDR ของ proxy ที่เชื่อถือได้

ติดตั้ง dependencies และสร้าง Prisma Client

```powershell
npm.cmd ci
npm.cmd --prefix ../me-prompt-tec-b ci
npm.cmd run db:validate:mongo
```

สำหรับฐาน MongoDB เฉพาะของแอป ใช้ `npm.cmd run db:push` เพื่อสร้าง collections และ indexes ตาม `prisma/mongodb.prisma` ตรวจฐานปลายทางก่อนใช้คำสั่งนี้กับฐานที่มีข้อมูลอยู่ การตั้ง URL ไปยัง MongoDB ใหม่จะเปิดฐานนั้นโดยตรง ข้อมูลที่บันทึกกับ PGlite/PostgreSQL ยังคงอยู่ในฐานเดิม

## เปิดใช้ในเครื่อง

- `npm.cmd run dev` หรือ `npm.cmd run dev:connected` เปิดทั้งสามบริการโดยใช้ฐานจาก env
- `npm.cmd run preview:demo` เปิดหน้าตัวอย่างพร้อมข้อมูลใน `.data/demo` และใช้ Google Login เดียวกันสำหรับหลังบ้าน
- `npm.cmd run dev:api` เปิด API อย่างเดียว และ `npm.cmd run dev:site` เปิดหน้าเว็บอย่างเดียว
- `npm.cmd run dev:admin` เปิดหลังบ้านพร้อมตรวจ API ถ้าต้องการเปิด Vite อย่างเดียวให้ใช้ `npm.cmd --prefix ../me-prompt-tec-b run dev:ui` แทน
- หน้าบ้าน `http://127.0.0.1:4317` หลังบ้าน `http://127.0.0.1:4318` และ API `http://127.0.0.1:4319`
- `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build` ใช้ตรวจทั้งโปรเจกต์
- ทดสอบหน้าหลังบ้านด้วย `npm.cmd --prefix ../me-prompt-tec-b run build` แล้วรัน `npm.cmd run test:admin` บนเครื่องที่มี Chrome ตัวทดสอบเปิดเซิร์ฟเวอร์ที่ 127.0.0.1 พอร์ต 4328 ใช้ PGlite ในหน่วยความจำและกล่องอีเมลจำลอง ภาพผลทดสอบอยู่ใน `output/playwright/`

ถ้าใช้ local PGlite ให้เว้น DATABASE_URL ในทุกแหล่งที่ API อ่าน ส่วนการติดตั้ง SQL เดิมยังใช้ PostgreSQL URL ได้ ใน production ต้องระบุ URL ฐานข้อมูล

## บัญชีและสิทธิ์

เข้าหลังบ้านด้วย Google หรืออีเมลกับรหัสผ่านของเว็บ สมาชิกใหม่สมัครผ่าน Google หรือยืนยันอีเมลด้วยลิงก์ก่อนตั้งรหัสผ่าน ระบบบันทึกเป็น “รออนุมัติ” สมาชิกที่รอหรือถูกระงับเปิดได้เฉพาะสถานะบัญชีและออกจากระบบ

แอดมินสูงสุดตั้งรหัสผ่านครั้งแรกได้จาก **ลืมรหัสผ่าน** โดยใช้อีเมล `ADMIN_EMAIL` และยืนยันทางกล่องอีเมลของตนเอง

เมื่อเข้าสู่ระบบแล้วเปิด [โปรไฟล์ของฉัน](http://127.0.0.1:4318/#/profile) เพื่อแก้ชื่อ ดูแผนก ตำแหน่ง ระดับ และสิทธิ์ของตนเอง การเปลี่ยนรหัสผ่านจากโปรไฟล์ต้องยืนยัน OTP ทางอีเมลก่อน และจะออกจากระบบทุกอุปกรณ์เมื่อสำเร็จ

แอดมินสูงสุดเปิด **รายชื่อแอดมิน** เพื่อเพิ่ม ลบ แก้ไข ระงับ หรือรีรหัสผ่านของพนักงานได้ การรีรหัสจะสร้างรหัสผ่านสุ่มใหม่ เก็บเป็น hash ถอน session เดิม และส่งรหัสผ่านชั่วคราวทางอีเมล หากส่งเมลไม่สำเร็จระบบจะคืน hash เดิมให้บัญชี

แอดมินสูงสุดเพิ่มคู่แผนก / ตำแหน่งใน **แผนกและตำแหน่ง** เลือกดู เพิ่ม แก้ไข หรือลบรายหน้า จากนั้นไปที่ **สมาชิกและการอนุมัติ** เลือกแผนก ตำแหน่งและอนุมัติสมาชิก การเปลี่ยนสิทธิ์มีผลกับคำขอ API ถัดไป หน้าเว็บอ่านสิทธิ์อีกครั้งเมื่อกลับมาโฟกัสหรือทุก 60 วินาที แอดมินสูงสุดเปิดทุกหน้าและจัดการสิทธิ์ได้เสมอ

## API และหน้าบ้าน

ให้ reverse proxy `/api/admin` ทั้งเส้นทางรวม OAuth callback ไปยัง API บน origin เดียวกับหลังบ้าน หน้าเว็บใช้ `COMPANY_API_ORIGIN` สำหรับ Next.js SSR และ rewrite ในตอน build และ runtime หลังบ้าน Vite dev/preview ใช้ตัวแปรเดียวกันจาก environment ของโปรเซสเพื่อเลือก upstream

- `GET /health` ตรวจฐานข้อมูล
- `GET /api/public/site` อ่านข้อมูลบริษัทและรายการที่เผยแพร่ พร้อมความสัมพันธ์ที่เผยแพร่ทั้งสองฝั่ง
- `POST /api/public/internship-applications` ส่งใบสมัคร
- `GET /api/admin/auth/google` เริ่ม Google Login, `GET /api/admin/session` อ่านบัญชีและสิทธิ์, `DELETE /api/admin/session` ออกจากระบบ
- `POST /api/admin/session/password-otp` ส่ง OTP สำหรับเปลี่ยนรหัสผ่านจากโปรไฟล์ และ `POST /api/admin/session/password-confirm` ยืนยัน OTP พร้อมรหัสผ่านใหม่
- `/api/admin/company` จัดการข้อมูลบริษัทหนึ่งรายการ ส่วน `services`, `people`, `projects`, `cohorts`, `partners`, `network-nodes` มีรายการ เพิ่ม แก้ไข และลบด้วยสิทธิ์แยกกัน
- `network-edges` ใช้สิทธิ์หน้าโครงข่าย ส่วน `internship-applications` ใช้สิทธิ์หน้าใบสมัคร
- แอดมินสูงสุดเพิ่มและลบสมาชิก รวมถึงกำหนดระดับตำแหน่งใน `roles` ระดับ 1 คือหัวหน้าแผนก ระดับ 2 คือรองหัวหน้า และระดับ 3 คือพนักงาน ตำแหน่งเดิมที่ยังไม่ได้กำหนดระดับใช้ระดับ 3
- `GET /api/admin/members/directory` แสดงสมาชิกตามแผนกและสิทธิ์ หัวหน้าและรองหัวหน้าแก้ชื่อ ตำแหน่งภายในแผนก สถานะ และลำดับรายชื่อของสมาชิกระดับเดียวกันหรือต่ำกว่าได้ พนักงานที่อนุมัติแล้วแก้ชื่อของตนเองผ่าน `PATCH /api/admin/session/profile`
- `POST /api/admin/members/:id/reset-password` ให้แอดมินสูงสุดสร้างรหัสผ่านสุ่มและส่งให้พนักงานทางอีเมล โดยไม่ส่งรหัสผ่านกลับใน API response

ภาษาไทยใช้ URL เดิม ภาษาอังกฤษอยู่ใต้ `/en` เช่น `/en/about#contact` ช่องภาษาอังกฤษที่เว้นว่างใช้ข้อความหลัก ส่วน **เว็บไซต์โปรเจกต์** ใช้ URL เดียวกันสำหรับ iframe และปุ่มเปิดเว็บในหน้ารายละเอียดผลงาน

ดูขอบเขตเดิมและลำดับพัฒนาใน [PLAN.md](PLAN.md)
