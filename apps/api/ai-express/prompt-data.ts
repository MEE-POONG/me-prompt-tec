import { randomUUID } from "node:crypto";

export const promptStatuses = ["pending", "approved", "rejected"] as const;
export type PromptStatus = typeof promptStatuses[number];
export type AuthorDonation = { bank: string; holder: string; account: string };
export type PromptContent = {
  title: string;
  category: string;
  author: string;
  email: string;
  prompt: string;
  result: string;
  resultUrl: string | null;
  donation: AuthorDonation | null;
};
export type PromptPost = PromptContent & {
  id: string;
  revision: string;
  imageAlt: string | null;
  status: PromptStatus;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
};

export function newPrompt(fields: PromptContent, submittedAt: string | null): PromptPost {
  return {
    ...fields, id: randomUUID(), revision: randomUUID(), imageAlt: null, status: "pending",
    reviewNote: "", submittedAt, reviewedAt: null,
  };
}

const examples = [
  [
    'สรุปงาน',
    'เปลี่ยนบันทึกประชุมเป็นรายการงาน',
    'ช่วยสรุปบันทึกต่อไปนี้เป็นรายการงาน ระบุชื่องาน ผู้รับผิดชอบ และกำหนดส่ง ถ้าขาดข้อมูลให้เขียนว่า “ยังไม่ระบุ” ใช้เฉพาะข้อมูลที่ให้\n\nเมย์ส่งแบบหน้าแรกวันพุธ ต้นตรวจ API วันศุกร์ ส่วนคู่มือยังไม่ได้ตกลงว่าใครทำ',
    '1. ส่งแบบหน้าแรก · เมย์ · วันพุธ\n2. ตรวจ API · ต้น · วันศุกร์\n3. จัดทำคู่มือ · ยังไม่ระบุ · ยังไม่ระบุ',
    'ตรวจว่ามีครบ 3 งานและไม่มีการเดาชื่อคนทำคู่มือ',
  ],
  [
    'การตลาด',
    'เขียนแคปชันขายน้ำพริก',
    'เขียนแคปชันขายน้ำพริก 5 แบบ แบบละไม่เกิน 3 บรรทัด ใส่ราคากระปุกละ 59 บาททุกแบบ ห้ามเติมสรรพคุณหรือโปรโมชัน หยุดเมื่อครบ 5 แบบ ไม่ต้องโพสต์',
    '1. มื้อนี้มีผักแล้วหรือยัง? เติมน้ำพริกอีกกระปุก แค่ 59 บาท\n2. น้ำพริกคู่ข้าวสวย กระปุกละ 59 บาท ทักมาสั่งได้เลย\n3. ทีมผักลวกต้องลอง น้ำพริกกระปุกละ 59 บาท\n4. วันนี้กินอะไรดี? ไข่ต้มกับน้ำพริกสักกระปุก 59 บาท\n5. ชวนเพื่อนมาจิ้มน้ำพริกด้วยกัน กระปุกละ 59 บาท',
    'นับให้ครบ 5 แบบ ตรวจราคาและคำกล่าวอ้างก่อนโพสต์',
  ],
  [
    'เขียนโค้ด',
    'รวมราคาสินค้าด้วย JavaScript',
    'เขียนฟังก์ชัน total(items) ด้วย JavaScript รับอาร์เรย์ที่มี price และ qty เป็นตัวเลข คืนผลรวมราคา × จำนวน ใช้ reduce โดยไม่ติดตั้งแพ็กเกจ แสดงตัวอย่าง 2 กรณี รวมกรณีอาร์เรย์ว่าง',
    'function total(items) {\n  return items.reduce((sum, item) =>\n    sum + item.price * item.qty, 0)\n}\ntotal([{ price: 59, qty: 2 }]) // 118\ntotal([]) // 0',
    'เรียกฟังก์ชันในโปรเจกต์ทดลองแล้วเทียบกับ 118 และ 0',
  ],
  [
    'จัดทีม AI',
    'วางแผนตรวจบทความก่อนเผยแพร่',
    'เป็นหัวหน้างาน ช่วยวางแผนตรวจบทความ 1 ชิ้น ใช้ลูกมือ 1 ตัวและที่ปรึกษาที่อ่านอย่างเดียว ระบุหน้าที่ เกณฑ์ผ่าน และจุดหยุด แก้ได้ 2 รอบ ห้ามเผยแพร่หรือแก้ต้นฉบับ เสนอแผนแล้วรอยืนยัน',
    'หัวหน้างานแยกข้ออ้างที่ต้องตรวจและเก็บต้นฉบับไว้\nลูกมือทำสำเนา ตรวจคำผิด และแนบหลักฐานของแต่ละข้ออ้าง\nที่ปรึกษาอ่านสำเนาและแจ้งเฉพาะจุดที่ขาดหลักฐาน\nผ่านเมื่อทุกข้อมีที่มาหรือถูกทำเครื่องหมายว่ายังยืนยันไม่ได้\nหยุดเมื่อผ่านหรือครบ 2 รอบ ส่งผลให้เจ้าของตัดสินใจ',
    'ตรวจว่าที่ปรึกษาไม่มีหน้าที่แก้ต้นฉบับและไม่มีขั้นตอนโพสต์อัตโนมัติ',
  ],
]

export function starterPrompts(): PromptPost[] {
  return examples.map(([category, title, prompt, result, tip]) => ({
    ...newPrompt({ category, title, prompt, result: "```\n" + result + "\n```\n\n**วิธีตรวจงาน**\n\n" + tip,
      author: "ทีม AI Express", email: "", resultUrl: null, donation: null }, null),
    status: "approved",
  }));
}
