import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, Cable, FolderOpen, GraduationCap, Layers3, LifeBuoy, Monitor, Network as NetworkIcon, UserRound } from "lucide-react";
import { CardShadow, Reveal } from "./motion.jsx";
import { NetworkDiagram } from "./network.jsx";
import { serviceAnchor } from "../lib/connected-scenes.mjs";
import { labels, localePath } from "../lib/i18n.mjs";

export function SectionTitle({ first, accent, href, link, icon: Icon, locale = "th" }) {
  return <div className="section-title">
    <h2>{Icon && <Icon className="section-icon" size={26} aria-hidden />}{first}<span className="accent">{accent}</span></h2>
    <div className="heading-line" aria-hidden />
    {href && <Link className="text-link" href={localePath(locale, href)}>{link}<ArrowRight size={17} aria-hidden /></Link>}
  </div>;
}

export function Empty({ children }) {
  return <p className="empty">{children}</p>;
}

export function Projects({ projects, locale = "th", empty = labels[locale].noProjects }) {
  if (!projects.length) return <Empty>{empty}</Empty>;
  return <div className="work-grid">
    {projects.map((project) => <CardShadow key={project.id}><article className="work-card interactive-card">
      <Link href={localePath(locale, `/projects/${project.slug}`)}>
        {project.cover_url ? <img src={project.cover_url} alt={project.cover_alt || ""} loading="lazy" width="1200" height="630" />
          : <div className="work-cover-fallback" aria-hidden><FolderOpen size={52} strokeWidth={1.15} /></div>}
        <div className="work-card-body">
          <div><h3>{project.title}</h3>{project.summary && <p>{project.summary}</p>}</div>
          <span className="card-arrow"><ArrowRight size={22} aria-hidden /></span>
        </div>
      </Link>
    </article></CardShadow>)}
  </div>;
}

export function People({ people, compact = false, locale = "th", empty = labels[locale].noContent }) {
  if (!people.length) return <Empty>{empty}</Empty>;
  return <div className={compact ? "people-grid compact" : "people-grid"}>
    {people.map((person) => <CardShadow tilt key={person.id}>
      <article className="person-card interactive-card">
        {person.photo_url ? <img src={person.photo_url} alt={person.photo_alt || ""} loading="lazy" width="480" height="480" />
          : <div className="avatar-placeholder" aria-hidden><UserRound size={48} strokeWidth={1.1} /></div>}
        <div className="person-copy">
          <h3>{person.display_name}</h3>
          {(person.cohortRole || person.title) && <p>{person.cohortRole || person.title}</p>}
          <Link className="text-link" href={localePath(locale, `/team/${person.slug}`)}>{labels[locale].viewWork}<ArrowRight size={17} aria-hidden /></Link>
        </div>
      </article>
    </CardShadow>)}
  </div>;
}

export function NetworkSection({ nodes, edges, locale = "th", copy: t = labels[locale], typography }) {
  return <section className="content-section network-section" id="network" tabIndex={-1} {...typography}>
    <SectionTitle first={t.network} accent={t.ourSystems} icon={NetworkIcon} />
    {nodes.length ? <>
      <p className="network-help">{t.networkIntro}</p>
      <NetworkDiagram nodes={nodes} edges={edges} locale={locale} />
    </> : <Empty>{t.noNetwork}</Empty>}
  </section>;
}

const serviceIcons = { web: Monitor, systems: Layers3, integration: Cable, support: LifeBuoy };

export function Services({ services, locale, copy: t = labels[locale], typography }) {
  return <section className="content-section" id="services" tabIndex={-1} {...typography}>
    <SectionTitle first={t.servicesBase} accent={t.servicesAccent} icon={BriefcaseBusiness} />
    {services.length ? <Reveal className="services-grid">
      {services.map((service) => {
        const Icon = serviceIcons[service.icon] || BriefcaseBusiness;
        return <article className={service.website_url ? "service-card interactive-card" : "service-card"}
          id={serviceAnchor(service.id)} tabIndex={-1} key={service.id} data-enter>
          <span className="service-icon"><Icon size={25} strokeWidth={1.8} aria-hidden /></span>
          <h3>{service.name}</h3>
          {service.description && <p>{service.description}</p>}
          {service.website_url && <a className="text-link" href={service.website_url}>{t.serviceDetails}<ArrowRight size={17} aria-hidden /></a>}
        </article>;
      })}
    </Reveal> : <Empty>{t.noServices}</Empty>}
  </section>;
}

export function Partners({ partners, locale = "th", copy: t = labels[locale], typography }) {
  return <section className="content-section" {...typography}>
    <SectionTitle accent={t.partners} />
    {partners.length ? <ul className="partner-grid">{partners.map((partner) => {
      const name = <>
        {partner.logo_url && <img src={partner.logo_url} alt={partner.logo_alt || ""} loading="lazy" />}
        <strong data-website-heading>{partner.name}</strong>
      </>;
      return <li key={partner.id}>{partner.website_url ? <a className="interactive-card" href={partner.website_url}>{name}</a> : <div>{name}</div>}</li>;
    })}</ul> : <Empty>{t.noPartners}</Empty>}
  </section>;
}

export function ApplyBanner({ locale = "th", copy: t = labels[locale], typography }) {
  return <section className="apply-banner" {...typography}>
    <h2><GraduationCap aria-hidden size={32} />{t.applyBase}<span className="accent">{t.internshipBase}</span></h2>
    <Link className="primary" href={localePath(locale, "/internships/apply")}>{t.applyForm}<ArrowRight size={20} aria-hidden /></Link>
  </section>;
}

export function PageHeading({ first, accent, children }) {
  return <div className="page-heading"><h1>{first}<span className="accent">{accent}</span></h1>{children && <p>{children}</p>}</div>;
}
