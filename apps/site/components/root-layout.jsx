import "@fontsource-variable/noto-sans-thai";
import "../app/site.css";
import "../app/network-services.css";
import "../app/website-typography.css";
import { Suspense } from "react";
import { Brand, SiteFrame } from "./chrome.jsx";
import { CircuitBackdrop } from "./motion.jsx";
import { getSite } from "../lib/site-data.mjs";
import { labels } from "../lib/i18n.mjs";
import { websiteImage, websiteOverrides } from "../lib/website-values.mjs";

export async function siteMetadata(locale) {
  const data = await getSite(locale);
  const { company } = data;
  const name = company?.name || "ME PROMPT TEC";
  return {
    title: { default: name, template: `%s | ${name}` },
    description: company?.summary || labels[locale].summary,
    icons: { icon: websiteImage(data, "favicon") },
  };
}

const themeScript = `try {
  const saved = localStorage.getItem("me-theme");
  if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
} catch {}`;

async function PublishedBrand({ locale }) {
  const { company } = await getSite(locale);
  return <Brand company={company} locale={locale} />;
}

export default function RootLayout({ children, locale }) {
  const brand = <Suspense fallback={<Brand locale={locale} />}><PublishedBrand locale={locale} /></Suspense>;
  const navigation = getSite(locale).then(data => websiteOverrides(data, "label", locale));
  return (
    <html lang={locale} suppressHydrationWarning>
      <head><meta name="color-scheme" content="light dark" /><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <CircuitBackdrop />
        <SiteFrame brand={brand} locale={locale} navigation={navigation}>{children}</SiteFrame>
      </body>
    </html>
  );
}
