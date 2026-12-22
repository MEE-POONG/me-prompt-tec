import { localePath } from "./i18n.mjs";

export const storyCopy = {
  th: {
    start: "เริ่มสำรวจ",
    skip: "ข้ามการเล่าเรื่อง",
    chapters: "ฉากใน ME Connected",
    companyChapter: "องค์กร ME PROMPT TEC",
    step: (position, total) => position === 0 ? `แนะนำบริษัท มีผลงานให้ชม ${total} รายการ` : `ผลงานที่ ${position} จาก ${total}`,
    openFlat: "เปิดหน้า ME Connected แบบ 2D",
    mock: "หน้าจอจำลอง · ข้อมูลตัวอย่าง",
    published: "ภาพจากผลงานที่เผยแพร่",
    projectIntro: "ดูข้อมูลที่เผยแพร่เกี่ยวกับโครงการนี้ในหน้าผลงาน",
    projectDetails: "ดูรายละเอียดผลงาน",
    serviceDetails: "ดูรายละเอียดบริการ",
    networkDetails: "ดูโครงข่ายระบบ",
    contactDetails: "สอบถามรายละเอียด",
    closingTitle: "มาคุยกันเรื่องโปรเจกต์ของคุณ",
    cta: "ใช้บริการของเรา",
    loading: "กำลังโหลดข้อมูล ME Connected",
  },
  en: {
    start: "Explore the story",
    skip: "Skip the story",
    chapters: "ME Connected chapters",
    companyChapter: "ME PROMPT TEC company",
    step: (position, total) => position === 0 ? `Company introduction. Projects on display: ${total}.` : `Project ${position} of ${total}`,
    openFlat: "Open ME Connected in 2D",
    mock: "UI mockup · Sample data",
    published: "Image from the published project",
    projectIntro: "Explore the published information on the project page.",
    projectDetails: "View project details",
    serviceDetails: "View service details",
    networkDetails: "View the system network",
    contactDetails: "Ask for details",
    closingTitle: "Let’s talk about your project",
    cta: "Work with us",
    loading: "Loading ME Connected content",
  },
};

// Curate the story here. Scene positions and the total are derived from this list.
const chapters = [
  {
    id: "me-team", name: "ME Team", theme: "blue", mock: "board",
    lead: {
      th: "งานทั้งทีมในบอร์ดเดียว",
      en: "One board for the team",
    },
    description: {
      th: "ดูงานที่วางแผนไว้ กำลังทำ และเสร็จแล้วบนบอร์ดตัวอย่าง",
      en: "See what’s planned, in progress, and done on a sample board.",
    },
  },
  {
    id: "me-doc", name: "ME Doc", theme: "violet", mock: "document",
    lead: {
      th: "เปิดตรงเรื่องที่ต้องใช้",
      en: "Find the section you need",
    },
    description: {
      th: "เปิดคู่มือตัวอย่างจากภาพรวม ไปถึงหัวข้อเตรียมเนื้อหาและตรวจงาน",
      en: "Browse the overview, content prep, and review in a sample handbook.",
    },
  },
  {
    id: "sabai-pos", name: "SabaiPOS", theme: "orange", mock: "receipt",
    lead: {
      th: "จากแก้วแรกถึงยอดรวม",
      en: "From first drink to total",
    },
    description: {
      th: "ชาเย็นกับอเมริกาโน พร้อมยอดชำระในออเดอร์ตัวอย่าง",
      en: "See Thai iced tea and an Americano on a sample receipt.",
    },
  },
];

const productKey = (value) => (value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function serviceAnchor(id) {
  return `service-${id}`;
}

export function connectedScenes(data, locale) {
  const t = storyCopy[locale];

  return chapters.map((chapter) => {
    const key = productKey(chapter.name);
    const project = data.projects.find(({ slug }) => productKey(slug) === key) ||
      data.projects.find(({ title }) => productKey(title) === key);
    const service = data.services?.find(({ name }) => productKey(name) === key);
    const node = data.network_nodes.find(({ name }) => productKey(name) === key);
    const publishedDescription = project?.summary || project?.description || service?.description || node?.description;
    // Keep story media local. Published links remain available through the existing detail pages.
    const cover = /^\/(media\/|api\/public\/projects\/images\/)/.test(project?.cover_url) ? project.cover_url : null;

    let href = localePath(locale, "/about#contact");
    let linkLabel = t.contactDetails;
    if (project) {
      href = localePath(locale, `/projects/${project.slug}`);
      linkLabel = t.projectDetails;
    } else if (service) {
      href = `#${serviceAnchor(service.id)}`;
      linkLabel = t.serviceDetails;
    } else if (node) {
      href = "#network";
      linkLabel = t.networkDetails;
    }

    return {
      id: chapter.id,
      name: project?.title || service?.name || node?.name || chapter.name,
      theme: chapter.theme,
      mock: chapter.mock,
      lead: publishedDescription || cover ? null : chapter.lead[locale],
      description: publishedDescription || (cover ? t.projectIntro : chapter.description[locale]),
      cover,
      coverAlt: cover ? project.cover_alt : "",
      href,
      linkLabel,
    };
  });
}
