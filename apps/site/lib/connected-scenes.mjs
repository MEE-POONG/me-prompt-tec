import { localePath } from "./i18n.mjs";
import { websiteDefaults, websiteOverrides } from "./website-values.mjs";

export const storyCopy = {
  th: {
    ...websiteDefaults("story", "th"),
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
    loading: "กำลังโหลดข้อมูล ME Connected",
  },
  en: {
    ...websiteDefaults("story", "en"),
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
    loading: "Loading ME Connected content",
  },
};

// Curate the story here. Scene positions and the total are derived from this list.
const chapters = [
  { id: "me-team", name: "ME Team", theme: "blue", mock: "board" },
  { id: "me-doc", name: "ME Doc", theme: "violet", mock: "document" },
  { id: "sabai-pos", name: "SabaiPOS", theme: "orange", mock: "receipt" },
];

const productKey = (value) => (value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function serviceAnchor(id) {
  return `service-${id}`;
}

export function connectedScenes(data, locale) {
  const t = storyCopy[locale];

  return chapters.map((chapter) => {
    const namespace = "chapter." + chapter.id;
    const copy = { ...websiteDefaults(namespace, locale), ...websiteOverrides(data, namespace, locale) };
    const key = productKey(chapter.name);
    const project = data.projects.find(({ slug }) => productKey(slug) === key) ||
      data.projects.find(({ title }) => productKey(title) === key);
    const service = data.services?.find(({ name }) => productKey(name) === key);
    const node = data.network_nodes.find(({ name }) => productKey(name) === key);
    const publishedDescription = project?.summary || project?.description || service?.description || node?.description;
    // Keep story media local. Published links remain available through the existing detail pages.
    const cover = /^\/(media\/|api\/public\/project-images\/)/.test(project?.cover_url) ? project.cover_url : null;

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
      lead: publishedDescription || cover ? null : copy.lead,
      description: publishedDescription || (cover ? t.projectIntro : copy.description),
      cover,
      coverAlt: cover ? project.cover_alt : "",
      href,
      linkLabel,
    };
  });
}
