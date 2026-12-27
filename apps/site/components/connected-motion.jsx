"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import Tilt from "react-parallax-tilt";
import { useMotionPreferences } from "./motion.jsx";
import styles from "./connected-story.module.css";

const StoryView = createContext({ depth: false, pointer: false, flat: false });
const duration = 1000;
const minimumStepTime = 700;
const scrollFollowTime = 105;
const clamp01 = (value) => Math.max(0, Math.min(1, value));

function previewPose(rank, total) {
  const depth = rank / Math.max(1, total - 1);
  const side = rank % 2 ? -1 : 1;
  return {
    x: side * 32 * depth,
    y: -32 * depth,
    angle: side * 5.5 * depth,
    scale: 1 - .075 * depth,
    brightness: 1 - .25 * depth,
  };
}

function useStoryScroll(root, pinned, stops) {
  useLayoutEffect(() => {
    const story = root.current;
    const panels = Array.from(story.querySelectorAll("[data-story-panel]"));
    const introArt = panels[0].querySelector("[data-story-depth]");
    const previews = panels.flatMap((panel, index) => {
      const card = panel.querySelector("[data-story-card]");
      return card ? [{ panel, card, index }] : [];
    });
    const previewSlots = new Map(previews.map(({ index }, slot) => [index, slot]));
    const poses = previews.map((_, rank) => previewPose(rank, previews.length));
    const panelIndices = new Map(panels.map((panel, index) => [panel.dataset.storyPanel, index]));
    const stopPanels = stops.map(({ id, panelId }) => panelIndices.get(panelId ?? id));
    const closing = story.querySelector("[data-story-closing]");
    const closingId = closing?.dataset.storyClosing;
    const links = new Map(Array.from(story.querySelectorAll("[data-chapter-link]"),
      (link) => [link.dataset.chapterLink, link]));
    const navLink = (panel) => links.get(panel?.dataset.storyPanel);
    const track = story.querySelector("[data-story-track]");
    const step = track?.firstElementChild?.getBoundingClientRect().height ?? 0;
    const frameElement = story.querySelector("[data-story-frame]");
    const stage = story.querySelector("[data-story-stage]");
    const siteHeader = track ? document.querySelector(".site-header") : null;
    const fan = { lift: 0 };
    let introAnimation;
    let fanAnimation;
    let active = -1;
    let frame = 0;
    let progress;
    let lastFrameTime = 0;
    let disposed = false;
    let nearViewport = true;
    let headerOffset;

    // Keep the current chapter if the browser changes height during the story.
    if (step) story.style.setProperty("--story-step", `${step}px`);

    function pinInset() {
      const measured = Number.parseFloat(story.style.getPropertyValue("--story-page-top"));
      return Number.isFinite(measured) ? measured : Number.parseFloat(getComputedStyle(frameElement).insetBlockStart) || 0;
    }

    function releaseDistance(bottom, inset) {
      return Math.max(0, inset + frameElement.offsetHeight - bottom);
    }

    function moveHeader(distance) {
      if (!siteHeader) return;
      const offset = -Math.min(siteHeader.offsetHeight + 1, distance);
      if (offset === headerOffset) return;
      siteHeader.style.setProperty("--story-header-offset", `${offset}px`);
      headerOffset = offset;
    }

    function setActive(index) {
      if (index === active) return;
      const previous = panels[active];
      const next = panels[index];
      const keepFocus = pinned && previous?.contains(document.activeElement);
      if (pinned) {
        next.inert = false;
        next.removeAttribute("aria-hidden");
        next.setAttribute("data-active-panel", "");
        if (keepFocus) next.focus({ preventScroll: true });
        for (const panel of previous ? [previous] : panels) {
          if (panel === next) continue;
          panel.inert = true;
          panel.removeAttribute("data-active-panel");
          panel.setAttribute("aria-hidden", "true");
        }
      }
      const previousLink = navLink(previous);
      const link = navLink(next);
      if (previousLink !== link) {
        previousLink?.removeAttribute("aria-current");
        link?.setAttribute("aria-current", "step");
      }
      const nav = link?.closest("nav");
      if (pinned && nav && nav.scrollWidth > nav.clientWidth) {
        const item = link.getBoundingClientRect();
        const bounds = nav.getBoundingClientRect();
        nav.scrollLeft += Math.max(0, item.right - bounds.right + 4) + Math.min(0, item.left - bounds.left - 4);
      }
      active = index;
    }

    function setClosing(visible) {
      if (!closing) return;
      if (!visible && closing.contains(document.activeElement)) panels[active].focus({ preventScroll: true });
      if (closing.inert === visible) closing.inert = !visible;
      closing.toggleAttribute("data-ending-visible", visible);
    }

    function fanLift(phase) {
      if (!fanAnimation) return 4 * phase * (1 - phase);
      fanAnimation.seek(phase * duration, true);
      return fan.lift;
    }

    function paintPreviews(from, to, mix, blend, opacity) {
      const total = previews.length;
      const fromSlot = previewSlots.get(from) ?? 0;
      const toSlot = previewSlots.get(to) ?? fromSlot;
      const leavingLift = fromSlot === toSlot ? 0 : fanLift(clamp01(blend / .88));
      const arrivingLift = fromSlot === toSlot ? 0 : fanLift(clamp01((blend - .12) / .88));

      previews.forEach(({ panel, card }, slot) => {
        const fromRank = (slot - fromSlot + total) % total;
        const toRank = (slot - toSlot + total) % total;
        const start = poses[fromRank];
        const end = poses[toRank];
        const interpolate = (key) => start[key] + (end[key] - start[key]) * mix;
        const leaving = slot === fromSlot ? leavingLift : 0;
        const arriving = slot === toSlot ? arrivingLift : 0;

        // Fan the two moving cards apart as they exchange depth.
        const swing = leaving - arriving;
        const x = (interpolate("x") + 43 * swing).toFixed(2);
        const y = (interpolate("y") + 20 * leaving - 16 * arriving).toFixed(2);
        const angle = (interpolate("angle") + 6 * swing).toFixed(2);
        const turn = (10 * swing).toFixed(2);
        const scale = (interpolate("scale") - .04 * leaving).toFixed(4);
        panel.style.setProperty("--preview-order", total - (mix >= .5 ? toRank : fromRank));
        card.style.transform = `translate3d(calc(${x} * var(--preview-unit)), calc(${y} * var(--preview-unit)), 0)
          rotateZ(calc(${angle} * var(--preview-degree))) rotateY(calc(${turn} * var(--preview-degree))) scale(${scale})`;
        card.style.filter = `brightness(${(interpolate("brightness") - .1 * leaving).toFixed(3)})`;
        card.style.opacity = opacity.toFixed(3);
      });
    }

    function update(time = performance.now()) {
      frame = 0;
      if (!track || !step) {
        const middle = window.innerHeight / 2;
        let nearest = Infinity;
        let index = 0;
        panels.forEach((panel, position) => {
          const { top, bottom } = panel.getBoundingClientRect();
          const distance = Math.max(top - middle, middle - bottom, 0);
          if (distance < nearest) {
            nearest = distance;
            index = position;
          }
        });
        setActive(index);
        return;
      }

      const { top, bottom } = track.getBoundingClientRect();
      const last = stops.length - 1;
      const inset = pinInset();
      const distance = releaseDistance(bottom, inset);
      const target = Math.max(0, Math.min(last, (inset - top) / step));
      const marker = document.activeElement.closest("[data-story-stop]");
      const directJump = marker && Math.abs(target - Math.round(target)) < .025 &&
        stops[Math.round(target)].id === marker.dataset.storyStop;
      const elapsed = Math.min(40, Math.max(0, time - lastFrameTime));
      lastFrameTime = time;

      // Follow native scrolling while giving every card swap time to play.
      if (progress === undefined || directJump || distance >= frameElement.offsetHeight || Math.abs(target - progress) < .003) {
        progress = target;
      } else {
        const remaining = target - progress;
        const easedTravel = Math.abs(remaining) * (1 - Math.exp(-elapsed / scrollFollowTime));
        progress += Math.sign(remaining) * Math.min(easedTravel, elapsed / minimumStepTime);
      }

      const fromStop = Math.floor(progress);
      const toStop = Math.min(last, fromStop + 1);
      const from = stopPanels[fromStop];
      const to = stopPanels[toStop];
      const blend = clamp01((progress - fromStop - .10) / .80);
      const eased = blend * blend * (3 - 2 * blend);
      // Two stops can share a panel. Keep its art steady while the ending appears.
      const mix = from === to ? 0 : eased;
      const release = clamp01(distance / (stage.clientHeight * .55));
      moveHeader(distance);
      const deckAlpha = previewSlots.has(from) ? 1 : previewSlots.has(to) ? mix : 0;
      panels.forEach((panel, index) => {
        const alpha = index === from ? 1 - mix : index === to ? mix : 0;
        panel.toggleAttribute("data-onstage", alpha > 0 || (deckAlpha > 0 && previewSlots.has(index)));
        panel.style.setProperty("--panel-alpha", alpha.toFixed(3));
      });
      if (deckAlpha > 0) paintPreviews(from, to, mix, blend, deckAlpha * (1 - release * .32));
      if (from === 0) introAnimation?.seek((.5 + .5 * Math.max(mix, release)) * duration, true);

      const stop = eased >= .5 ? toStop : fromStop;
      const stopId = stops[stop].id;
      setActive(stopPanels[stop]);
      const atEnding = stopId === closingId;
      setClosing(atEnding);
      if (marker?.dataset.storyStop === stopId) {
        (atEnding ? closing : panels[active]).focus({ preventScroll: true });
      }
      if (progress !== target) schedule();
    }

    function schedule() {
      if (!frame && nearViewport) frame = requestAnimationFrame(update);
    }

    siteHeader?.setAttribute("data-story-header", "");
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
      nearViewport = entry.isIntersecting;
      if (!nearViewport) {
        progress = undefined;
        if (siteHeader) moveHeader(releaseDistance(entry.boundingClientRect.bottom, pinInset()));
      }
      schedule();
    }, { rootMargin: "12% 0px" }) : null;
    observer?.observe(story);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    update();

    if (pinned) import("animejs").then(({ animate }) => {
      if (disposed) return;
      introAnimation = animate(introArt, {
        scale: [.94, 1, .96], rotateX: [9, 0, -5], rotateY: [-10, 0, 7],
        duration, ease: "inOutSine", autoplay: false,
      });
      fanAnimation = animate(fan, { lift: [0, 1, 0], duration, ease: "inOutSine", autoplay: false });
      schedule();
    }).catch(() => {});

    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      siteHeader?.removeAttribute("data-story-header");
      siteHeader?.style.removeProperty("--story-header-offset");
      story.style.removeProperty("--story-step");
      for (const panel of panels) {
        panel.inert = false;
        panel.removeAttribute("aria-hidden");
        panel.removeAttribute("data-active-panel");
        panel.removeAttribute("data-onstage");
        panel.style.removeProperty("--panel-alpha");
        panel.style.removeProperty("--preview-order");
      }
      for (const { card } of previews) {
        card.style.removeProperty("transform");
        card.style.removeProperty("filter");
        card.style.removeProperty("opacity");
      }
      navLink(panels[active])?.removeAttribute("aria-current");
      if (closing) {
        closing.inert = false;
        closing.removeAttribute("data-ending-visible");
      }
      introAnimation?.revert();
      fanAnimation?.revert();
    };
  }, [root, pinned, stops]);
}

export function StoryMotion({ staticView = false, stops, rail, children }) {
  const root = useRef(null);
  const wasPinned = useRef(false);
  const { reduced, pointer } = useMotionPreferences();
  const [supportsDepth, setSupportsDepth] = useState(null);
  const [tall, setTall] = useState(false);
  const [fits, setFits] = useState(true);

  useEffect(() => {
    const forcedColors = matchMedia("(forced-colors: active)");
    const height = matchMedia("(min-height: 640px)");
    const supported = CSS.supports("perspective", "900px") && CSS.supports("transform-style", "preserve-3d") &&
      CSS.supports("position", "sticky") && "inert" in HTMLElement.prototype && "ResizeObserver" in window;
    const update = () => {
      setSupportsDepth(supported && !forcedColors.matches);
      setTall(height.matches);
      setFits(true);
    };
    update();
    forcedColors.addEventListener("change", update);
    window.addEventListener("resize", update, { passive: true });
    return () => {
      forcedColors.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const pinned = Boolean(!staticView && supportsDepth && !reduced && tall && fits && stops.length > 1);
  const flat = staticView || (supportsDepth !== null && !pinned);

  useLayoutEffect(() => {
    if (!pinned) return;
    const story = root.current;
    const stage = story.querySelector("[data-story-stage]");
    const siteHeader = document.querySelector(".site-header");
    const bodies = Array.from(stage.querySelectorAll("[data-story-panel] > div"));
    const closing = stage.querySelector("[data-story-closing]");
    const closingBody = closing?.previousElementSibling;
    const chapters = bodies.filter((body) => body === closingBody || body.firstElementChild.hasAttribute("data-story-chapter"));
    const copies = Array.from(stage.querySelectorAll("[data-story-copy]"));
    const exhibits = Array.from(stage.querySelectorAll("[data-story-exhibit]"));
    function verifyFit() {
      const pageTop = Math.max(0, Math.ceil(story.getBoundingClientRect().top + window.scrollY));
      story.style.setProperty("--story-page-top", `${pageTop}px`);
      const copyHeight = Math.max(0, ...copies.map((copy) => copy.offsetHeight));
      const exhibitHeight = Math.max(0, ...exhibits.map((exhibit) => exhibit.offsetHeight));
      story.style.setProperty("--chapter-copy-height", `${copyHeight}px`);
      story.style.setProperty("--chapter-copy-inset", `${Math.max(0, (exhibitHeight - copyHeight) / 2)}px`);

      const available = stage.clientHeight;
      const chapterHeight = Math.max(0, ...chapters.map((chapter) => chapter.offsetHeight));
      const closingRoom = closing ? available - closingBody.offsetHeight - closing.offsetHeight : Infinity;
      const chapterInset = Math.max(0, Math.min((available - chapterHeight) / 2, closingRoom));
      story.style.setProperty("--chapter-inset", `${chapterInset}px`);
      story.style.setProperty("--chapter-align", "start");
      // Decorative layers can project past the frame. Measure the content boxes.
      if (closingRoom < -1 || bodies.some((body) => body.offsetHeight > available + 1)) setFits(false);
    }
    const observer = new ResizeObserver(verifyFit);
    if (siteHeader) observer.observe(siteHeader);
    observer.observe(stage);
    if (closing) observer.observe(closing);
    for (const body of bodies) {
      observer.observe(body);
      for (const child of body.children) observer.observe(child);
    }
    for (const copy of copies) observer.observe(copy);
    for (const exhibit of exhibits) observer.observe(exhibit);
    verifyFit();

    const layoutProperties = ["--story-page-top", "--chapter-copy-height", "--chapter-copy-inset", "--chapter-inset", "--chapter-align"];
    // Refreshes can replace the inline measurements while keeping this frame mounted.
    const layoutObserver = new MutationObserver(() => {
      if (layoutProperties.some((property) => !story.style.getPropertyValue(property))) verifyFit();
    });
    layoutObserver.observe(story, { attributes: true, attributeFilter: ["style"] });
    return () => {
      layoutObserver.disconnect();
      observer.disconnect();
      for (const property of layoutProperties) story.style.removeProperty(property);
    };
  }, [pinned, stops]);

  useLayoutEffect(() => {
    if (wasPinned.current === pinned) return;
    wasPinned.current = pinned;

    const target = document.getElementById(window.location.hash.slice(1));
    if (target && document.getElementById("main")?.contains(target)) target.scrollIntoView();
  }, [pinned]);

  useStoryScroll(root, pinned, stops);

  return <StoryView.Provider value={{ depth: pinned, pinned, pointer, flat }}>
    <div className={styles.story} data-flat={flat ? "true" : undefined} data-pinned={pinned ? "true" : undefined} ref={root}>
      <div className={styles.journey}>
        <div className={styles.frame} data-story-frame>
          {rail}
          <div className={styles.stage} data-story-stage>{children}</div>
        </div>
        {pinned && <div className={styles.track} data-story-track>
          {stops.map(({ id, heading }) => <div className={styles.stop} data-story-stop={id} id={id}
            role="group" aria-labelledby={heading} tabIndex={-1} key={id} />)}
        </div>}
      </div>
    </div>
  </StoryView.Provider>;
}

export function StoryPanel({ id, heading, theme, ending, children }) {
  const { pinned } = useContext(StoryView);
  return <div className={styles.panel} data-story-panel={id} data-scene-theme={theme} data-has-ending={ending ? "" : undefined}
    id={pinned ? undefined : id} role="group" aria-labelledby={heading} tabIndex={-1}>
    <div className={styles.panelBody}>{children}</div>
    {ending && <section className={styles.closing} data-story-closing={ending.id}
      id={pinned ? undefined : ending.id} aria-labelledby={ending.heading} tabIndex={-1} {...ending.typography}>
      <h2 id={ending.heading}>{ending.title}</h2>
      <div className={styles.closingActions}>{ending.actions}</div>
    </section>}
  </div>;
}

function StoryMark({ mark, animate }) {
  const [theme, setTheme] = useState("dark");
  const [failed, setFailed] = useState("");
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    const root = document.documentElement;
    const update = () => setTheme(root.dataset.theme || (query.matches ? "dark" : "light"));
    update();
    query.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { query.removeEventListener("change", update); observer.disconnect(); };
  }, []);
  const selected = mark[theme] ?? mark.dark;
  const playGif = animate && failed !== selected.gif;
  const bundled = playGif ? selected.bundledGif : selected.bundledStill;
  return <picture className={styles.mark} data-bundled-mark={bundled || undefined}
    data-bundled-still={selected.bundledStill || undefined}>
    {playGif &&
      <source media="(prefers-reduced-motion: reduce), (forced-colors: active)" srcSet={selected.still} />}
    <img src={playGif ? selected.gif : selected.still} width="720" height="438" alt="" fetchPriority="high"
      onError={playGif ? () => setFailed(selected.gif) : undefined} />
  </picture>;
}

export function StoryTilt({ mark, children }) {
  const { depth, pointer, flat } = useContext(StoryView);

  return <div className={styles.depthPlane} data-story-depth>
    <Tilt tiltEnable={depth && pointer} tiltMaxAngleX={4} tiltMaxAngleY={5} perspective={1050} transitionSpeed={340}>
      {mark ? <StoryMark mark={mark} animate={depth && !flat} /> : children}
    </Tilt>
  </div>;
}
