import Link from "next/link";
import { ArrowDown, ArrowRight, ExternalLink, Mail, MapPin, Phone } from "lucide-react";
import { Empty, PageHeading } from "./content.jsx";
import { getSite } from "../lib/site-data.mjs";
import { websiteLabels } from "../lib/i18n.mjs";
import { websiteImage } from "../lib/website-values.mjs";
import { websiteTypography } from "../lib/website-typography.ts";

export async function aboutMetadata(locale) {
  const t = websiteLabels(await getSite(locale), locale);
  return { title: t.about, description: `${t.about} · ${t.contact}` };
}

export default async function AboutPage({ locale }) {
  const data = await getSite(locale);
  const t = websiteLabels(data, locale);
  const { company, unavailable } = data;
  const name = company?.name || "ME PROMPT TEC";
  const email = company?.contact_email;
  const phone = company?.contact_phone;
  const address = company?.contact_address;
  const site = company?.contact_url;
  const dial = phone?.replace(/[\s().-]/g, "");
  const contact = [
    { label: t.email, icon: Mail, value: email, href: email && `mailto:${email}` },
    { label: t.phone, icon: Phone, value: phone, href: /^\+?\d{5,17}$/.test(dial) ? `tel:${dial}` : null },
    { label: t.address, icon: MapPin, value: address },
    { label: t.otherContact, icon: ExternalLink, value: site && t.externalContact, href: site },
  ].filter(({ value }) => value);

  return <article className="inner-page">
    <div className="company-intro" {...websiteTypography(data, "about")}>
      <div>
        <PageHeading first={t.aboutBase} accent={t.us} />
        <h2 className="company-name">{name}</h2>
        {unavailable ? <Empty>{t.loadCompanyError}</Empty> : <>
          <p className="company-summary">{company?.summary || t.summary}</p>
          {company?.description && company.description !== company.summary &&
            <p className="detail-copy">{company.description}</p>}
        </>}
        <Link className="text-link company-contact-link" href="#contact">{t.contact}<ArrowDown size={18} aria-hidden /></Link>
      </div>
      <div className="about-art company-art" style={{ "--about-art": `url(${websiteImage(data, "about-art")})` }} aria-hidden="true" />
    </div>
    <section className="content-section company-contact" id="contact" aria-labelledby="contact-title" tabIndex={-1} {...websiteTypography(data, "contact")}>
      <div>
        <h2 id="contact-title">{t.contactBase}<span className="accent">{t.us}</span></h2>
        <p>{t.channels} {name}</p>
      </div>
      {contact.length ? <address className="contact-details">
        <dl>{contact.map(({ label, icon: Icon, value, href }) => <div className="contact-entry" key={label}>
          <dt><Icon size={21} aria-hidden />{label}</dt>
          <dd>{href ? <a href={href}>{value}<ArrowRight size={16} aria-hidden /></a> : value}</dd>
        </div>)}</dl>
      </address> : <Empty>{t.noContact}</Empty>}
    </section>
  </article>;
}
