import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { localePath } from "../../lib/i18n.mjs";
import "./ai-express.css";

export default function AiExpressEntry({ locale }) {
  const english = locale === "en";
  return <aside className="aix-project-entry" aria-labelledby="aix-entry-title">
    <BookOpen size={24} aria-hidden />
    <div>
      <h2 id="aix-entry-title">AI Express</h2>
      <p>{english ? "A Thai guide to organizing AI agents and building OpenBot prompts." : "คู่มือจัดทีม AI พร้อมเครื่องมือสร้าง Prompt สำหรับ OpenBot"}</p>
    </div>
    <Link className="text-link" href={localePath(locale, "/ai-express")}>
      {english ? "Explore AI Express" : "เปิดคู่มือ AI"}<ArrowRight size={18} aria-hidden />
    </Link>
  </aside>;
}
