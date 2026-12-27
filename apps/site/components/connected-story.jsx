import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Building2, ChevronRight } from "lucide-react";
import { StoryMotion, StoryPanel, StoryTilt } from "./connected-motion.jsx";
import { MockScreen } from "./connected-mock.jsx";
import { FragmentLink } from "./fragment-link.jsx";
import { connectedScenes, storyCopy } from "../lib/connected-scenes.mjs";
import { websiteLabels, localePath } from "../lib/i18n.mjs";
import { websiteImage, websiteOverrides } from "../lib/website-values.mjs";
import { websiteTypography } from "../lib/website-typography.ts";
import styles from "./connected-story.module.css";

const introId = "me-connected";
const closingId = "our-services";
const closingHeading = "connected-service-title";

function StoryCounter({ locale, position, total }) {
  return <div className={styles.step}>
    <span className={styles.screenReader}>{storyCopy[locale].step(position, total)}</span>
    <span aria-hidden="true">{position}/{total}</span>
  </div>;
}

function heroMark(data, theme) {
  const stillKey = `hero-${theme}-still`;
  const gifKey = `hero-${theme}-gif`;
  const media = data?.website_content?.media;
  return {
    still: websiteImage(data, stillKey),
    gif: websiteImage(data, gifKey),
    bundledStill: !media?.[stillKey],
    bundledGif: !media?.[gifKey],
  };
}

function StoryIntro({ locale, data, firstId, total, pending = false }) {
  const t = websiteLabels(data, locale);
  const copy = { ...storyCopy[locale], ...websiteOverrides(data, "story", locale) };
  const company = data?.company;
  const titleId = pending ? "connected-title-pending" : "connected-title";

  return <section className={styles.intro} aria-labelledby={titleId} {...websiteTypography(data, "connected")}>
    <div className={styles.introCopy}>
      {pending ? <div className={styles.step} aria-hidden="true"><i className={styles.stepSkeleton} /></div> :
        <StoryCounter locale={locale} position={0} total={total} />}
      <h1 id={titleId} lang="en">ME <span>Connected</span></h1>
      {pending ? <div className={styles.introSkeleton} aria-hidden="true"><i /><i /><i /></div> : <>
        <p className={styles.introLead} data-website-heading>{company?.headline || t.headline}{" "}
          {company?.headline_accent || (!company?.headline && t.accent)}</p>
        <p>{company?.summary || t.summary}</p>
        <div className={styles.introActions}>
          {firstId && <FragmentLink className={styles.solidLink} href={`#${firstId}`}>
            {copy.start}<ArrowDown size={19} aria-hidden />
          </FragmentLink>}
          <FragmentLink className={styles.quietLink} href={`#${closingId}`}>
            {copy.skip}<ArrowRight size={17} aria-hidden />
          </FragmentLink>
        </div>
      </>}
    </div>
    <div className={styles.heroArt} aria-hidden="true">
      <StoryTilt mark={{ light: heroMark(data, "light"), dark: heroMark(data, "dark") }} />
    </div>
  </section>;
}

function Chapter({ scene, position, total, locale, typography }) {
  const copy = storyCopy[locale];
  const heading = `${scene.id}-title`;
  const DetailLink = scene.href.startsWith("#") ? FragmentLink : Link;
  return <section className={styles.chapter} data-story-chapter data-theme={scene.theme} aria-labelledby={heading} {...typography}>
    <div className={styles.chapterCopy}>
      <div data-story-copy>
        <StoryCounter locale={locale} position={position} total={total} />
        <h2 id={heading}>{scene.name}</h2>
        <div className={styles.chapterText}>
          {scene.lead && <p className={styles.chapterLead} data-website-heading>{scene.lead}</p>}
          <p className={styles.description}>{scene.description}</p>
        </div>
        <DetailLink className={styles.chapterLink} href={scene.href} prefetch={false}>
          {scene.linkLabel}<span className={styles.screenReader}>{` ${scene.name}`}</span>
          <ArrowUpRight size={19} aria-hidden />
        </DetailLink>
      </div>
    </div>
    <figure className={styles.exhibit} data-story-exhibit>
      <div className={styles.surface} data-story-card>
        <StoryTilt>
          {scene.cover ? <img className={styles.publishedCover} src={scene.cover} alt={scene.coverAlt || ""}
            width="1200" height="680" loading="lazy" decoding="async" /> :
            <MockScreen scene={scene} locale={locale} label={copy.mock} />}
        </StoryTilt>
      </div>
      <figcaption className={scene.cover ? undefined : styles.screenReader}>{scene.cover ? copy.published : copy.mock}</figcaption>
    </figure>
  </section>;
}

export function ConnectedStory({ data, locale, staticView }) {
  const scenes = connectedScenes(data, locale);
  const t = websiteLabels(data, locale);
  const copy = { ...storyCopy[locale], ...websiteOverrides(data, "story", locale) };
  const chapterTypography = websiteTypography(data, "connected-scenes");
  const total = scenes.length;
  const lastPanelId = scenes.at(-1)?.id ?? introId;
  const endingStop = { id: closingId, heading: closingHeading, panelId: lastPanelId };
  const stops = [
    { id: introId, heading: "connected-title" },
    ...scenes.map(({ id }) => ({ id, heading: `${id}-title` })),
    endingStop,
  ];
  const ending = {
    ...endingStop,
    title: copy.closingTitle,
    typography: websiteTypography(data, "connected"),
    actions: <>
      <Link className={styles.solidLink} href={localePath(locale, "/about#contact")} prefetch={false}>
        {copy.cta}<ArrowUpRight size={20} aria-hidden />
      </Link>
      <FragmentLink className={styles.quietLink} href="#projects">{t.workBase}{t.our}<ArrowDown size={17} aria-hidden /></FragmentLink>
    </>,
  };
  const rail = <div className={styles.rail} data-story-rail>
    <nav aria-label={copy.chapters}>
      <ol className={styles.chapterIndex}>
        <li><FragmentLink href={`#${introId}`} data-chapter-link={introId} aria-label={copy.companyChapter}>
          <Building2 size={19} aria-hidden />
        </FragmentLink></li>
        {scenes.map((scene) => <li key={scene.id}>
          <ChevronRight size={14} aria-hidden />
          <FragmentLink href={`#${scene.id}`} data-chapter-link={scene.id}>{scene.name}</FragmentLink>
        </li>)}
      </ol>
    </nav>
  </div>;
  return <StoryMotion staticView={staticView} stops={stops} rail={rail}>
    <StoryPanel id={introId} heading="connected-title" ending={lastPanelId === introId ? ending : undefined}>
      <StoryIntro locale={locale} data={data} firstId={scenes[0]?.id} total={total} />
    </StoryPanel>
    {scenes.map((scene, index) => (
      <StoryPanel id={scene.id} heading={`${scene.id}-title`} theme={scene.theme}
        ending={scene.id === lastPanelId ? ending : undefined} key={scene.id}>
        <Chapter scene={scene} position={index + 1} total={total} locale={locale} typography={chapterTypography} />
      </StoryPanel>
    ))}
  </StoryMotion>;
}

export function ConnectedStoryPending({ locale }) {
  const copy = storyCopy[locale];
  return <>
    <noscript>
      <style>{`.${styles.pendingStory} { display: none }`}</style>
      <a className="primary" href={`${localePath(locale, "/")}?view=2d`}>{copy.openFlat}</a>
    </noscript>
    <div className={styles.pendingStory}>
      <p role="status" className={styles.screenReader}>{copy.loading}</p>
      <div className={styles.story} aria-busy="true">
        <div className={styles.rail} aria-hidden="true"><div className={styles.indexSkeleton}><i /><i /><i /></div></div>
        <StoryIntro locale={locale} pending />
        <div className={styles.chapter} aria-hidden="true">
          <div className={styles.introSkeleton}><i /><i /><i /></div><div className={styles.mockSkeleton} />
        </div>
      </div>
    </div>
  </>;
}
