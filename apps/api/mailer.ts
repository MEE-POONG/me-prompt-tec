import nodemailer from "nodemailer";
import type { AccountMailer } from "./passwords.ts";

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    character =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );

function emailHtml({
  preheader,
  eyebrow,
  title,
  lead,
  content,
}: {
  preheader: string;
  eyebrow: string;
  title: string;
  lead: string;
  content: string;
}) {
  return `<!doctype html>
<html lang="th">
  <head>
    <meta charset="utf-8">
    <meta name="x-apple-disable-message-reformatting">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;background:#f2f6fc;color:#101d39;font-family:Arial,'Noto Sans Thai',sans-serif;-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f2f6fc;width:100%;">
      <tr>
        <td align="center" style="padding:28px 12px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:640px;background:#ffffff;border:1px solid #dce4ef;border-radius:18px;overflow:hidden;">
            <tr>
              <td style="padding:28px 30px;background:#101d39;background-image:linear-gradient(135deg,#101d39 0%,#1554ec 70%,#9d2465 100%);color:#ffffff;">
                <div style="font-size:13px;letter-spacing:.16em;font-weight:700;">ME PROMPT TEC</div>
                <div style="margin-top:12px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#dceaff;">${escapeHtml(eyebrow)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:34px 30px 24px;">
                <h1 style="margin:0;color:#101d39;font-size:28px;line-height:1.25;letter-spacing:-.02em;">${escapeHtml(title)}</h1>
                <p style="margin:14px 0 0;color:#52617b;font-size:16px;line-height:1.7;">${escapeHtml(lead)}</p>
                <div style="margin-top:24px;color:#263551;font-size:15px;line-height:1.75;">${content}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 30px 26px;border-top:1px solid #dce4ef;color:#697992;font-size:12px;line-height:1.65;">
                อีเมลอัตโนมัติจากระบบหลังบ้าน ME PROMPT TEC<br>
                หากคุณไม่ได้ทำรายการนี้ ไม่ต้องดำเนินการใด ๆ กับอีเมลฉบับนี้
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

const button = (url: string, label: string) =>
  `<p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 20px;border-radius:10px;background:#1554ec;color:#ffffff;text-decoration:none;font-weight:700;">${escapeHtml(label)}</a></p>`;

export function accountMailer(
  env: Record<string, string | undefined>,
): AccountMailer | undefined {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) return undefined;
  const port = Number(env.SMTP_PORT || 587),
    secure = env.SMTP_SECURE
      ? env.SMTP_SECURE.toLowerCase() === "true"
      : port === 465;
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure,
    requireTLS: !secure,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 10000,
    socketTimeout: 20000,
  });
  const from = {
    name: env.SMTP_FROM_NAME || "ME PROMPT TEC",
    address: env.SMTP_FROM_EMAIL || env.SMTP_USER,
  };
  return {
    async send(to, purpose, url) {
      const title =
          purpose === "register"
            ? "ยืนยันอีเมลสำหรับบัญชีหลังบ้าน"
            : "ตั้งรหัสผ่านบัญชีหลังบ้านใหม่",
        subject = "ME PROMPT TEC · " + title,
        text =
          title +
          "\n\nเปิดลิงก์นี้ภายใน 30 นาทีเพื่อตั้งรหัสผ่าน\n" +
          url +
          "\n\nหากคุณไม่ได้ขอลิงก์นี้ คุณสามารถข้ามอีเมลฉบับนี้ได้";
      await transport.sendMail({
        from,
        to,
        subject,
        text,
        html: emailHtml({
          preheader: "ลิงก์สำหรับจัดการบัญชีหลังบ้าน ME PROMPT TEC",
          eyebrow: purpose === "register" ? "ACCOUNT · VERIFY" : "ACCOUNT · RECOVERY",
          title,
          lead: "จัดการบัญชีหลังบ้านของคุณได้อย่างปลอดภัยจากลิงก์ด้านล่าง",
          content:
            `<p>ลิงก์นี้ใช้ได้ครั้งเดียวและหมดอายุภายใน 30 นาที</p>` +
            button(url, purpose === "register" ? "ยืนยันอีเมลและตั้งรหัสผ่าน" : "ตั้งรหัสผ่านใหม่") +
            `<p style="color:#697992;font-size:13px;">ถ้าปุ่มเปิดไม่ได้ ให้คัดลอกลิงก์นี้ไปวางในเบราว์เซอร์:<br><span style="word-break:break-all;">${escapeHtml(url)}</span></p>`,
        }),
      });
    },
    async sendOtp(to, code, purpose = "password") {
      if (purpose === "ai-express") {
        const title = "รหัสเข้าสู่ระบบ AI Express";
        const instruction = "กรอกรหัสนี้ในหน้าเข้าสู่ระบบ AI Express ภายใน 5 นาที";
        const result = await transport.sendMail({
          from, to,
          subject: "ME PROMPT TEC · " + title,
          text: title + "\n\nรหัสของคุณคือ " + code + "\n" + instruction +
            "\nรหัสใช้ได้ครั้งเดียว หากคุณไม่ได้เป็นผู้ขอ ให้ละเว้นอีเมลนี้",
          html: emailHtml({
            preheader: title, eyebrow: "AI EXPRESS · OTP", title, lead: instruction,
            content: `<p style="font-size:32px;letter-spacing:.2em;font-weight:800;color:#1554ec">${escapeHtml(code)}</p><p>รหัสใช้ได้ครั้งเดียว</p>`,
          }),
        });
        if (!result.accepted.includes(to)) throw new Error("AI Express OTP recipient was rejected");
        return;
      }
      const title = "รหัส OTP สำหรับเปลี่ยนรหัสผ่าน";
      await transport.sendMail({
        from,
        to,
        subject: "ME PROMPT TEC · " + title,
        text:
          title +
          "\n\nรหัสของคุณคือ " +
          code +
          "\nรหัสใช้ได้ 10 นาที และใช้ได้ครั้งเดียว\n\nหากคุณไม่ได้ทำรายการนี้ ให้ข้ามอีเมลฉบับนี้ได้เลย",
        html: emailHtml({
          preheader: "รหัส OTP สำหรับยืนยันการเปลี่ยนรหัสผ่าน",
          eyebrow: "SECURITY · OTP",
          title,
          lead: "กรอกรหัสนี้ในหน้าต่างเปลี่ยนรหัสผ่านภายใน 10 นาที",
          content:
            `<div style="margin:22px 0;padding:18px 20px;border:1px solid #c7d2e2;border-radius:12px;background:#edf3fb;text-align:center;color:#1554ec;font-size:30px;letter-spacing:.28em;font-weight:800;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;">${escapeHtml(code)}</div>` +
            `<p style="color:#697992;font-size:13px;">รหัสนี้ใช้ได้ครั้งเดียว หากคุณไม่ได้เป็นผู้ขอ ให้ข้ามอีเมลฉบับนี้และตรวจสอบเซสชันของบัญชี</p>`,
        }),
      });
    },
    async sendTemporaryPassword(to, password, name, purpose = "reset") {
      const invitation = purpose === "invite";
      const title = invitation ? "บัญชีหลังบ้านของคุณถูกสร้างแล้ว" : "รหัสผ่านชั่วคราวสำหรับหลังบ้าน";
      const greeting = name.trim() ? `สวัสดี ${name.trim()}` : "สวัสดีทีมงาน";
      const introduction = invitation
        ? "แอดมินสูงสุดสร้างบัญชีให้คุณ ใช้อีเมลนี้และรหัสผ่านด้านล่างเพื่อเข้าสู่ระบบ บัญชีจะใช้งานหลังบ้านได้เมื่อแอดมินอนุมัติ"
        : "แอดมินสูงสุดได้สร้างรหัสผ่านใหม่ให้บัญชีหลังบ้านของคุณ";
      const nextStep = invitation
        ? "หลังบัญชีได้รับอนุมัติ ให้เปลี่ยนรหัสผ่านที่หน้าโปรไฟล์ของฉัน หากคุณไม่รู้จักบัญชีนี้ โปรดติดต่อแอดมินสูงสุด"
        : "เข้าสู่ระบบแล้วเปลี่ยนรหัสผ่านที่หน้าโปรไฟล์ของฉัน หากคุณไม่ได้ขอรีรหัส โปรดติดต่อแอดมินสูงสุดทันที";
      const delivery = await transport.sendMail({
        from,
        to,
        subject: "ME PROMPT TEC · " + title,
        text: [title, greeting, introduction, "รหัสผ่านของคุณ: " + password, nextStep].join("\n\n"),
        html: emailHtml({
          preheader: invitation ? "รหัสผ่านสำหรับเข้าหลังบ้านครั้งแรก" : "แอดมินสูงสุดสร้างรหัสผ่านใหม่ให้บัญชีของคุณ",
          eyebrow: "SECURITY · ADMIN",
          title,
          lead: greeting,
          content:
            `<p>${escapeHtml(introduction)}</p>` +
            `<div style="margin:22px 0;padding:18px 20px;border:1px solid #c7d2e2;border-radius:12px;background:#edf3fb;text-align:center;color:#101d39;font-size:20px;letter-spacing:.08em;font-weight:800;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;word-break:break-all;">${escapeHtml(password)}</div>` +
            `<p>${escapeHtml(nextStep)} อย่าส่งต่อรหัสนี้ให้ผู้อื่น</p>`,
        }),
      });
      if (!delivery.accepted.length) throw new Error("SMTP did not accept the recipient");
    },
  };
}
