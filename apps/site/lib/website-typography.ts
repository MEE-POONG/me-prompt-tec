export const websiteFonts = {
  "noto-sans-thai": { name: "Noto Sans Thai", family: '"Noto Sans Thai Variable", system-ui, sans-serif' },
  prompt: { name: "Prompt", family: '"Prompt", system-ui, sans-serif' },
  anuphan: { name: "Anuphan", family: '"Anuphan Variable", system-ui, sans-serif' },
  "noto-serif-thai": { name: "Noto Serif Thai", family: '"Noto Serif Thai Variable", Georgia, serif' },
  "noto-sans-thai-looped": { name: "Noto Sans Thai Looped", family: '"Noto Sans Thai Looped Variable", system-ui, sans-serif' },
  sarabun: { name: "Sarabun", family: '"Sarabun", system-ui, sans-serif' },
};

export type WebsiteFont = keyof typeof websiteFonts;
export type TypographyRole = "heading" | "body";
type Preset = { id: number; label: string; font: WebsiteFont; weight: number; leading: number; tracking: number };

export const typographyPresets = {
  heading: [
    { id: 1, label: "เรียบคม", font: "noto-sans-thai", weight: 700, leading: 1.25, tracking: -0.025 },
    { id: 2, label: "หนาเด่น", font: "prompt", weight: 800, leading: 1.2, tracking: -0.03 },
    { id: 3, label: "เบาโปร่ง", font: "anuphan", weight: 500, leading: 1.35, tracking: 0.015 },
    { id: 4, label: "บรรณาธิการ", font: "noto-serif-thai", weight: 600, leading: 1.32, tracking: 0 },
    { id: 5, label: "กะทัดรัด", font: "noto-sans-thai-looped", weight: 700, leading: 1.16, tracking: -0.04 },
    { id: 6, label: "โปสเตอร์", font: "sarabun", weight: 800, leading: 1.22, tracking: 0.025 },
  ],
  body: [
    { id: 1, label: "อ่านสบาย", font: "noto-sans-thai", weight: 400, leading: 1.65, tracking: 0 },
    { id: 2, label: "กระชับ", font: "anuphan", weight: 500, leading: 1.45, tracking: -0.012 },
    { id: 3, label: "โปร่ง", font: "sarabun", weight: 400, leading: 1.88, tracking: 0.012 },
    { id: 4, label: "ย่อหน้ายาว", font: "noto-serif-thai", weight: 400, leading: 1.8, tracking: 0 },
    { id: 5, label: "คำบรรยาย", font: "noto-sans-thai-looped", weight: 400, leading: 1.54, tracking: 0.018 },
    { id: 6, label: "ข้อความนำ", font: "prompt", weight: 600, leading: 1.58, tracking: 0 },
  ],
} satisfies Record<TypographyRole, Preset[]>;

export const typographySections = {
  connected: "หน้าแรก · ME Connected",
  "connected-scenes": "ME Connected · ฉากผลงาน",
  projects: "ผลงาน",
  about: "เกี่ยวกับเรา",
  services: "บริการ",
  team: "ทีมงาน",
  internships: "รุ่นฝึกงาน",
  network: "โครงข่าย",
  partners: "พันธมิตร",
  contact: "ติดต่อ",
  application: "สมัครฝึกงาน",
  privacy: "ข้อมูลส่วนบุคคล",
  "ai-express": "AI Express",
} as const;

export type TypographySection = keyof typeof typographySections;
type TypographyChoice = { preset: number | null; font: WebsiteFont | null };
export type TypographySettings = Record<TypographyRole, TypographyChoice>;

export const defaultWebsiteFont: WebsiteFont = "noto-sans-thai";
export const defaultTypography: TypographySettings = {
  heading: { preset: null, font: null },
  body: { preset: null, font: null },
};

export function hasTypographySettings({ heading, body }: TypographySettings) {
  return heading.preset !== null || heading.font !== null || body.preset !== null || body.font !== null;
}

type PublishedContent = { website_content?: { typography?: Partial<Record<TypographySection, TypographySettings>> } };

export function websiteTypography(data: PublishedContent | undefined, section: TypographySection) {
  const settings = data?.website_content?.typography?.[section];
  if (!settings || !hasTypographySettings(settings)) return {};

  const heading = typographyPresets.heading.find(preset => preset.id === settings.heading.preset);
  const body = typographyPresets.body.find(preset => preset.id === settings.body.preset);
  const headingFont = websiteFonts[settings.heading.font ?? heading?.font ?? defaultWebsiteFont];
  const bodyFont = websiteFonts[settings.body.font ?? body?.font ?? defaultWebsiteFont];

  return {
    "data-website-typography": section,
    "data-website-heading-style": heading ? "" : undefined,
    "data-website-body-style": body ? "" : undefined,
    style: {
      "--website-heading-font": headingFont.family,
      "--website-heading-weight": heading?.weight,
      "--website-heading-leading": heading?.leading,
      "--website-heading-tracking": heading && `${heading.tracking}em`,
      "--website-body-font": bodyFont.family,
      "--website-body-weight": body?.weight,
      "--website-body-leading": body?.leading,
      "--website-body-tracking": body && `${body.tracking}em`,
    },
  };
}
