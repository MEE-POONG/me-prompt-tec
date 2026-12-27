import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import { ApplicationForm } from "./application.jsx";
import { ApplyBanner, Empty, PageHeading, People, Projects, SectionTitle } from "./content.jsx";
import { cohortPeople, formatDate, getSite, projectsForPeople } from "../lib/site-data.mjs";
import { labels, localePath, websiteLabels } from "../lib/i18n.mjs";
import { websiteTypography } from "../lib/website-typography.ts";
import { CardShadow, Reveal } from "./motion.jsx";
import AiExpressEntry from "./ai-express/entry.jsx";

const sections = { projects: "projects", team: "team", internships: "interns", privacy: "privacy" };

export async function contentMetadata({ params, locale }) {
  const { slug: [section, item] } = await params;
  const data = await getSite(locale);
  const t = websiteLabels(data, locale);
  if (!item || (section === "internships" && item === "apply")) {
    return { title: item ? t.apply : t[sections[section]] || t.home };
  }
  const entries = { projects: data.projects, team: data.people, internships: data.cohorts }[section] || [];
  const record = entries.find((entry) => entry.slug === item);
  return { title: record?.title && section === "projects" ? record.title : record?.display_name || record?.name || t[sections[section]] };
}

function Back({ href, children, locale }) {
  return <Link className="text-link back-link" href={localePath(locale, href)}><ArrowLeft size={18} aria-hidden />{children}</Link>;
}

function PortfolioPage({ project, data, locale }) {
  const t = labels[locale];
  const people = new Map(data.people.map((person) => [person.id, person]));
  const contributors = data.contributors.filter((member) => member.project_id === project.id);
  return <article className="inner-page" {...websiteTypography(data, "projects")}>
    <Back href="/projects" locale={locale}>{t.allWork}</Back>
    <PageHeading accent={project.title}>{project.summary}</PageHeading>
    {project.cover_url && <img className="detail-cover" src={project.cover_url} alt={project.cover_alt || ""} width="1440" height="680" />}
    {project.description && <p className="detail-copy">{project.description}</p>}
    {project.content_blocks?.length > 0 && <div className="project-story">
      {project.content_blocks.map((block, index) => {
        if (block.type === "text") return <p key={index} className="detail-copy">{locale === "en" && block.text_en || block.text}</p>;
        const caption = locale === "en" && block.alt_en || block.alt;
        return <Reveal key={index}><figure data-enter>
          <CardShadow tilt><img src={block.url} alt={caption || ""} loading="lazy" /></CardShadow>
          {caption && <figcaption>{caption}</figcaption>}
        </figure></Reveal>;
      })}
    </div>}
    {project.project_url && <section className="content-section project-preview" aria-labelledby="preview-title">
      <div className="preview-heading">
        <div>
          <h2 id="preview-title"><span className="accent">{t.preview}</span></h2>
          <p id="preview-help">{t.previewHelp}</p>
        </div>
        <a className="primary" href={project.project_url} target="_blank" rel="noopener noreferrer">
          {t.openProject}<ExternalLink size={18} aria-hidden />
        </a>
      </div>
      <iframe className="project-frame" title={`${t.previewFor} ${project.title}`} src={project.project_url}
        aria-describedby="preview-help" loading="lazy" sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" />
    </section>}
    <section className="content-section"><SectionTitle first={t.contributorBase} accent={t.contributorAccent} />
      <People people={contributors.map((member) => ({ ...people.get(member.person_id), cohortRole: member.role }))} compact locale={locale} />
    </section>
  </article>;
}

function TeamMember({ person, data, locale }) {
  const t = labels[locale];
  return <article className="inner-page" {...websiteTypography(data, "team")}>
    <Back href="/team" locale={locale}>{t.team}</Back>
    <div className="profile-intro">
      {person.photo_url && <img src={person.photo_url} alt={person.photo_alt || ""} width="240" height="240" />}
      <div><PageHeading accent={person.display_name}>{person.title}</PageHeading>
        {person.biography && <p className="detail-copy">{person.biography}</p>}
      </div>
    </div>
    <section className="content-section"><SectionTitle first={t.workedBase} accent={t.workedAccent} /><Projects projects={projectsForPeople(data, [person])} locale={locale} /></section>
  </article>;
}

function Cohort({ cohort, data, locale }) {
  const t = websiteLabels(data, locale);
  const people = cohortPeople(data, cohort);
  return <article className="inner-page" {...websiteTypography(data, "internships")}>
    <Back href="/internships" locale={locale}>{t.allCohorts}</Back>
    <PageHeading accent={cohort.name}>{formatDate(cohort.starts_on, locale)}{cohort.ends_on ? ` – ${formatDate(cohort.ends_on, locale)}` : ""}</PageHeading>
    {cohort.description && <p className="detail-copy">{cohort.description}</p>}
    <section className="content-section"><SectionTitle first={t.student} accent={t.studentAccent} /><People people={people} compact locale={locale} /></section>
    <section className="content-section"><SectionTitle first={locale === "en" ? "This " : t.workBase} accent={t.cohortProjects} /><Projects projects={projectsForPeople(data, people)} locale={locale} /></section>
  </article>;
}

export default async function Page({ params, locale }) {
  const { slug } = await params;
  const [section, item] = slug;
  if (!Object.hasOwn(sections, section) || slug.length > 2 || (section === "privacy" && item)) notFound();
  const data = await getSite(locale);
  const t = websiteLabels(data, locale);
  if (section === "internships" && item === "apply") {
    return <div className="inner-page narrow" {...websiteTypography(data, "application")}><Back href="/internships" locale={locale}>{t.interns}</Back>
      <PageHeading first={t.applyBase} accent={t.internshipBase}>{t.applyIntro}</PageHeading>
      <ApplicationForm enabled={data.applications_open} locale={locale} closedMessage={t.applyClosed} />
    </div>;
  }
  if (section === "privacy") return <article className="inner-page narrow" {...websiteTypography(data, "privacy")}>
    <PageHeading first={t.privacyBase} accent={t.privacyAccent} />
    <p className="detail-copy">{t.privacyText}</p>
  </article>;
  if (data.unavailable) return <div className="inner-page"><PageHeading accent={t[sections[section]]} /><Empty>{t.loadContentError}</Empty></div>;

  if (section === "projects") {
    if (!item) return <div className="inner-page" {...websiteTypography(data, "projects")}>
      <PageHeading first={t.workBase} accent={t.our} /><AiExpressEntry locale={locale} /><Projects projects={data.projects} locale={locale} />
    </div>;
    const project = data.projects.find((entry) => entry.slug === item);
    if (!project) notFound();
    return <PortfolioPage project={project} data={data} locale={locale} />;
  }
  if (section === "team") {
    if (!item) return <div className="inner-page" {...websiteTypography(data, "team")}>
      <PageHeading first={t.teamBase} accent={t.teamAccent} /><People people={data.people.filter((person) => person.is_staff)} locale={locale} />
    </div>;
    const person = data.people.find((entry) => entry.slug === item);
    if (!person) notFound();
    return <TeamMember person={person} data={data} locale={locale} />;
  }
  if (item) {
    const cohort = data.cohorts.find((entry) => entry.slug === item);
    if (!cohort) notFound();
    return <Cohort cohort={cohort} data={data} locale={locale} />;
  }
  return <div className="inner-page">
    <div {...websiteTypography(data, "internships")}>
      <PageHeading accent={t.interns} />
      {data.cohorts.length ? <ul className="cohort-list">{data.cohorts.map((cohort) => <li key={cohort.id}>
        <Link className="interactive-card" href={localePath(locale, `/internships/${cohort.slug}`)}>
          <strong data-website-heading>{cohort.name}</strong><span data-website-copy>{formatDate(cohort.starts_on, locale)}<ArrowRight size={19} aria-hidden /></span>
        </Link>
      </li>)}</ul> : <Empty>{t.noCohorts}</Empty>}
    </div>
    <ApplyBanner locale={locale} copy={t} typography={websiteTypography(data, "application")} />
  </div>;
}
