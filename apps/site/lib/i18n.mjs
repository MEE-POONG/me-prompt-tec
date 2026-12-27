import { websiteDefaults, websiteOverrides } from "./website-values.mjs";

export const labels = {
  th: {
    ...websiteDefaults("label", "th"),
    home: "หน้าหลัก", skip: "ข้ามไปเนื้อหา", nav: "เมนูหลัก", footer: "เมนูท้ายเว็บ",
    contact: "ติดต่อเรา",
    noServices: "ยังไม่มีข้อมูลบริการที่เผยแพร่", serviceDetails: "ดูรายละเอียด", visitSystem: "เปิดระบบ",
    light: "ใช้ธีมสว่าง", dark: "ใช้ธีมกลางคืน", openMenu: "เปิดเมนู", closeMenu: "ปิดเมนู",
    privacy: "ข้อมูลส่วนบุคคล", switchLanguage: "Switch to English",
    headline: "เทคโนโลยีที่เราสร้าง", accent: "เติบโตไปกับคนของเรา", summary: "รู้จักบริษัทผ่านผลงาน ทีมพัฒนา และระบบที่เราเชื่อมเข้าด้วยกัน",
    explore: "สำรวจผลงาน",
    loadCompanyError: "โหลดข้อมูลบริษัทไม่ได้ในขณะนี้", loadContentError: "โหลดข้อมูลไม่ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง",
    cohortWork: "ดูผลงานรุ่นนี้", internshipInfo: "ดูข้อมูลฝึกงาน",
    noLatest: "ยังไม่มีข้อมูลนักศึกษาฝึกงานรุ่นล่าสุด", noProjects: "ยังไม่มีผลงานที่เผยแพร่",
    noContent: "ยังไม่มีข้อมูลที่เผยแพร่", viewWork: "ดูผลงาน",
    networkLinks: "ความเชื่อมโยงของระบบ",
    noNetwork: "ยังไม่มีข้อมูลโครงข่ายที่เผยแพร่", noPartners: "ยังไม่มีรายชื่อพันธมิตรที่เผยแพร่",
    apply: "สมัครฝึกงาน",
    email: "อีเมล", phone: "โทรศัพท์", address: "ที่อยู่",
    otherContact: "ช่องทางอื่น", externalContact: "เปิดช่องทางติดต่อ", noContact: "ยังไม่มีช่องทางติดต่อที่เผยแพร่",
    allWork: "ผลงานทั้งหมด", openProject: "เปิดเว็บไซต์โปรเจกต์", preview: "ผลงานเว็บ", previewFor: "เว็บไซต์โปรเจกต์",
    previewHelp: "เลื่อนดูได้ในกรอบ หากเว็บปลายทางไม่อนุญาตให้ฝัง ให้เปิดเว็บไซต์โดยตรง",
    contributorBase: "ผู้ร่วม", contributorAccent: "พัฒนา", workedBase: "ผลงานที่", workedAccent: "ร่วมพัฒนา",
    allCohorts: "รุ่นฝึกงานทั้งหมด", student: "นักศึกษา", studentAccent: "ฝึกงาน", cohortProjects: "ของรุ่นนี้", noCohorts: "ยังไม่มีรุ่นฝึกงานที่เผยแพร่",
    notFound: "ไม่พบหน้านี้", backHome: "กลับหน้าหลัก",
    applySent: "ได้รับใบสมัครแล้ว", applyReply: "ทีมงานจะติดต่อกลับทางอีเมลที่คุณระบุ",
    formName: "ชื่อและนามสกุล", formSchool: "สถาบันการศึกษา", formInterest: "สาขาที่สนใจ", formPortfolio: "ลิงก์ผลงาน (ถ้ามี)",
    formRead: "ฉันอ่าน", formNotice: "ข้อมูลการใช้ข้อมูลส่วนบุคคลสำหรับการสมัคร", formReadEnd: "แล้ว",
    formBad: "กรุณาตรวจรูปแบบอีเมลและลิงก์ผลงาน", formBusy: "ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง",
    formFailed: "ส่งใบสมัครไม่ได้ในขณะนี้ กรุณาลองอีกครั้ง", formConnection: "เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง",
    formSending: "กำลังส่งใบสมัคร…", formSend: "ส่งใบสมัคร",
    enableTilt: "เปิดเอฟเฟกต์การเอียง", disableTilt: "ปิดเอฟเฟกต์การเอียง",
    deniedTilt: "ยังไม่ได้อนุญาตให้ใช้เซนเซอร์การเอียง", unsupportedTilt: "เบราว์เซอร์นี้เปิดเอฟเฟกต์การเอียงไม่ได้",
  },
  en: {
    ...websiteDefaults("label", "en"),
    home: "Home", skip: "Skip to content", nav: "Main navigation", footer: "Footer navigation",
    contact: "Contact us",
    noServices: "No published services yet.", serviceDetails: "View details", visitSystem: "Open system",
    light: "Use light theme", dark: "Use dark theme", openMenu: "Open menu", closeMenu: "Close menu",
    privacy: "Privacy", switchLanguage: "เปลี่ยนเป็นภาษาไทย",
    headline: "The technology we build", accent: "grows with our people", summary: "Get to know our company through our projects, the people behind them, and the systems we connect.",
    explore: "Explore our work",
    loadCompanyError: "Company information is temporarily unavailable.", loadContentError: "This information is temporarily unavailable. Please try again.",
    cohortWork: "See this cohort's work", internshipInfo: "Explore internships",
    noLatest: "The latest internship cohort has not been published.", noProjects: "No published projects yet.",
    noContent: "No published information yet.", viewWork: "View work",
    networkLinks: "System connections",
    noNetwork: "No published system network yet.", noPartners: "No published partners yet.",
    apply: "Apply for an internship",
    email: "Email", phone: "Phone", address: "Address",
    otherContact: "Other channels", externalContact: "Open contact channel", noContact: "No contact channels have been published.",
    allWork: "All projects", openProject: "Open project website", preview: "Project website", previewFor: "Project website for",
    previewHelp: "Scroll inside the frame. If the site blocks embedded viewing, open it in a new tab.",
    contributorBase: "Project ", contributorAccent: "contributors", workedBase: "Projects they ", workedAccent: "worked on",
    allCohorts: "All internship cohorts", student: "Our ", studentAccent: "interns", cohortProjects: "cohort's work", noCohorts: "No published internship cohorts yet.",
    notFound: "Page not found", backHome: "Back to home",
    applySent: "Application received", applyReply: "Our team will use the email address you provided to contact you.",
    formName: "Full name", formSchool: "School or university", formInterest: "Area of interest", formPortfolio: "Portfolio link (optional)",
    formRead: "I have read the", formNotice: "privacy information for internship applicants", formReadEnd: ".",
    formBad: "Please check your email address and portfolio link.", formBusy: "Too many requests. Please wait a moment and try again.",
    formFailed: "Your application could not be sent. Please try again.", formConnection: "Could not connect. Please try again.",
    formSending: "Sending…", formSend: "Submit application",
    enableTilt: "Enable device tilt", disableTilt: "Disable device tilt",
    deniedTilt: "Device orientation permission was not granted.", unsupportedTilt: "This browser cannot use the tilt effect.",
  },
};

export function websiteLabels(data, locale) {
  return { ...labels[locale], ...websiteOverrides(data, "label", locale) };
}

export function localePath(locale, path) {
  if (path.startsWith("#")) return path;
  const original = path.replace(/^\/en(?=[\/?#]|$)/, "");
  const neutral = original.startsWith("/") ? original : "/" + original;
  if (locale === "th") return neutral;
  return /^\/(?:[?#]|$)/.test(neutral) ? "/en" + neutral.slice(1) : "/en" + neutral;
}
