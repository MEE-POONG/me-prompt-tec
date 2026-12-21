import "@fontsource-variable/noto-sans-thai";
import "../app/site.css";
import "../app/network-services.css";
import { SiteFrame } from "./chrome.jsx";
import { CircuitBackdrop } from "./motion.jsx";
import { getSite } from "../lib/site-data.mjs";
import { labels } from "../lib/i18n.mjs";

export async function siteMetadata(locale) {
  const { company } = await getSite(locale);
  const name = company?.name || "ME PROMPT TEC";
  return {
    title: { default: name, template: `%s | ${name}` },
    description: company?.summary || labels[locale].summary,
    icons: { icon: "/media/me-logo.webp" },
  };
}

const themeScript = `try {
  const saved = localStorage.getItem("me-theme");
  if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
} catch {}`;

export default async function RootLayout({ children, locale }) {
  const { company } = await getSite(locale);
  return (
    <html lang={locale} suppressHydrationWarning>
      <head><meta name="color-scheme" content="light dark" /><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <CircuitBackdrop />
        <SiteFrame company={company} locale={locale}>{children}</SiteFrame>
      </body>
    </html>
  );
}
