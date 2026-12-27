import Link from "next/link";
import { ArrowLeft, BookOpen, ChevronDown, ExternalLink, Heart, Layers, ListChecks, ShieldUser, Sparkles } from "lucide-react";
import { FragmentLink, ScrollToDeferredFragment } from "../fragment-link.jsx";
import { localePath } from "../../lib/i18n.mjs";
import { getSite } from "../../lib/site-data.mjs";
import { websiteTypography } from "../../lib/website-typography.ts";
import { Builder } from "./prompts.jsx";
import { Examples } from "./examples.jsx";
import { Library, Donation } from "./library.jsx";
import { HeroMotion } from "./hero-motion.jsx";
import { lessons } from "./lessons.mjs";
import "./ai-express.css";

const media = "/media/ai-express";
const sections = [
  ["#guide", "สรุป 5 บท", BookOpen],
  ["#prompt", "สร้าง Prompt", Sparkles],
  ["#examples", "ตัวอย่าง Prompt", ListChecks],
  ["#software", "คลังซอฟต์แวร์", Layers],
  ["#donate", "สนับสนุน", Heart],
];

export const metadata = {
  title: "AI Express · คู่มือจัดทีม AI",
  description: "อ่านสรุป 5 บทจากอินโฟกราฟิกที่อ้างอิงแนวคิดของ 9arm แล้วเขียน Prompt ตั้งค่า OpenBot จากเป้าหมาย เกณฑ์ผ่าน จุดหยุด และข้อห้าม",
};

function Guide() {
  return <section id="guide" className="aix-section" aria-labelledby="aix-guide-title" tabIndex={-1}>
    <div className="aix-guide-heading">
      <h2 id="aix-guide-title"><BookOpen aria-hidden /> สรุปแนวคิดจาก 9arm</h2>
      <p>อ่านครบทั้ง 5 บทจากอินโฟกราฟิกชุด AI Express ที่อ้างอิงคลิป State of AI ปี 2026</p>
    </div>
    <div className="aix-lessons">
      {lessons.map((lesson, index) => <details key={lesson.title.join(" ")} id={`lesson-${index + 1}`} tabIndex={-1}>
        <summary>
          <span className="aix-lesson-number" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
          <span>{lesson.title.join(" ")}</span>
          <ChevronDown aria-hidden />
        </summary>
        <div className="aix-lesson-body">
          <p>{lesson.intro}</p>
          <dl>
            {lesson.rows.map(([heading, text]) => <div key={heading}>
              <dt>{heading}</dt>
              <dd>{text}</dd>
            </div>)}
          </dl>
          <a className="text" href={`${media}/summary${index + 1}.webp`} target="_blank" rel="noreferrer">
            ดูภาพต้นฉบับบทที่ {index + 1}<ExternalLink aria-hidden />
          </a>
        </div>
      </details>)}
    </div>
  </section>;
}

export default async function ExpressPage({ locale }) {
  const data = await getSite(locale);
  return <article className="aix" lang="th" {...websiteTypography(data, "ai-express")}>
    <div className="aix-breadcrumb">
      <Link href={localePath(locale, "/projects")} className="text"><ArrowLeft aria-hidden /> {locale === "en"
        ? <span lang="en">Projects</span> : "ผลงานทั้งหมด"}</Link>
    </div>
    <section className="aix-hero" aria-labelledby="aix-title">
      <div className="aix-hero-copy">
        <p className="aix-product">AI Express</p>
        <h1 id="aix-title">จัดทีม AI<br/><span className="accent">เหมือนมีลูกน้อง</span></h1>
        <p>อ่านสรุปแนวคิดจาก 9arm แล้วสร้าง Prompt สำหรับตั้งค่า OpenBot</p>
        <div className="actions">
          <FragmentLink className="btn primary" href="#prompt"><Sparkles aria-hidden /> สร้าง Prompt</FragmentLink>
          <FragmentLink className="btn" href="#guide"><BookOpen aria-hidden /> อ่านสรุป</FragmentLink>
        </div>
      </div>
      <HeroMotion>
        <img src={`${media}/express.webp`} width={1536} height={1024} fetchPriority="high" alt="หุ่นยนต์หัวหน้าทีมโบกมือบนรถด่วนสีเขียว" />
      </HeroMotion>
    </section>

    <nav aria-label="หัวข้อในหน้า AI Express" className="aix-index">
      {sections.map(([href, name, Icon]) => <FragmentLink href={href} key={href}><Icon aria-hidden />{name}</FragmentLink>)}
    </nav>
    <Guide />
    <Builder />
    <Examples />
    <Library />
    <Donation />
    <div className="aix-admin-link">
      <Link className="text" href={localePath(locale, "/ai-express/admin")} prefetch={false}><ShieldUser aria-hidden /> ผู้ดูแล AI Express</Link>
    </div>
    <ScrollToDeferredFragment />
  </article>;
}
