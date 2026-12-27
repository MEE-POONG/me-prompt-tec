import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, GraduationCap, UsersRound } from "lucide-react";
import { ConnectedStory, ConnectedStoryPending } from "./connected-story.jsx";
import { ApplyBanner, NetworkSection, Partners, People, Projects, SectionTitle, Services } from "./content.jsx";
import { ScrollToDeferredFragment } from "./fragment-link.jsx";
import { cohortPeople, getSite } from "../lib/site-data.mjs";
import { websiteLabels, localePath } from "../lib/i18n.mjs";
import { websiteImage } from "../lib/website-values.mjs";
import { websiteTypography } from "../lib/website-typography.ts";

async function HomeContent({ locale, staticView }) {
  const data = await getSite(locale);
  const t = websiteLabels(data, locale);
  const { company } = data;
  const spotlight = data.projects.filter((project) => project.featured);
  const latest = data.cohorts.find((cohort) => cohort.id === data.latest_cohort_id);
  return <>
    <ConnectedStory data={data} locale={locale} staticView={staticView} />
    {data.unavailable && <p className="empty" role="status">{t.loadCompanyError}</p>}
    <section className="content-section" id="projects" tabIndex={-1} {...websiteTypography(data, "projects")}>
      <SectionTitle first={t.workBase} accent={t.our} href="/projects" link={t.allProjects} locale={locale} />
      <Projects projects={(spotlight.length ? spotlight : data.projects).slice(0, 2)} locale={locale} />
    </section>
    <section className="content-section about" id="about" {...websiteTypography(data, "about")}>
      <div>
        <h2>{t.know}<span className="accent">{t.us}</span></h2>
        <p>{company?.description || company?.summary || t.defaultIntro}</p>
        <Link className="text-link" href={localePath(locale, "/about")}>{t.company}<ArrowRight size={19} aria-hidden /></Link>
      </div>
      <div className="about-art" style={{ "--about-art": `url(${websiteImage(data, "about-art")})` }} aria-hidden />
    </section>
    <Services services={data.services ?? []} locale={locale} copy={t} typography={websiteTypography(data, "services")} />
    <section className="content-section" id="team" {...websiteTypography(data, "team")}>
      <SectionTitle first={t.teamBase} accent={t.teamAccent} href="/team" link={t.allTeam} icon={UsersRound} locale={locale} />
      <People people={data.people.filter((person) => person.is_staff).slice(0, 4)} locale={locale} />
    </section>
    <section className="content-section" id="interns" {...websiteTypography(data, "internships")}>
      <SectionTitle first={t.internally} accent={t.latest} icon={GraduationCap} locale={locale}
        href={latest ? `/internships/${latest.slug}` : "/internships"}
        link={latest ? t.cohortWork : t.internshipInfo} />
      {latest && <h3 className="cohort-name">{latest.name}</h3>}
      <People people={latest ? cohortPeople(data, latest) : []} compact empty={t.noLatest} locale={locale} />
    </section>
    <NetworkSection nodes={data.network_nodes} edges={data.network_edges} locale={locale} copy={t} typography={websiteTypography(data, "network")} />
    <Partners partners={data.partners} locale={locale} copy={t} typography={websiteTypography(data, "partners")} />
    <ApplyBanner locale={locale} copy={t} typography={websiteTypography(data, "application")} />
    <ScrollToDeferredFragment />
  </>;
}

export default function Home({ locale, staticView = false }) {
  if (staticView) return <HomeContent locale={locale} staticView />;

  return <Suspense fallback={<ConnectedStoryPending locale={locale} />}>
    <HomeContent locale={locale} />
  </Suspense>;
}
