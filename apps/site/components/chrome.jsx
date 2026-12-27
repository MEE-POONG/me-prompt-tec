"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun, X } from "lucide-react";
import { labels, localePath } from "../lib/i18n.mjs";
import { FragmentLink } from "./fragment-link.jsx";

const links = [
  { href: "/#about", label: "introduction" },
  { href: "/#services", label: "services" },
  { href: "/projects", label: "projects" },
  { href: "/team", label: "team" },
  { href: "/internships", label: "interns" },
  { href: "/about", label: "about" },
];

export function Brand({ company, locale }) {
  return <Link className="brand" href={localePath(locale, "/")} aria-label={labels[locale].home}>
    <img src={company?.logo_url || "/media/me-logo.webp"} alt={company?.logo_alt || ""} width="59" height="29" />
    <span>{company?.name || "ME PROMPT TEC"}</span>
  </Link>;
}

function useTheme() {
  const [theme, setTheme] = useState(null);
  useEffect(() => {
    const preference = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setTheme(document.documentElement.dataset.theme || (preference.matches ? "dark" : "light"));
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  return [theme, () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("me-theme", next); } catch {}
    setTheme(next);
  }];
}

function NavigationLinks({ captions, locale, path, close }) {
  return links.map(({ href, label }) => <Link key={href} href={localePath(locale, href)} onClick={close}
    aria-current={path === href || path?.startsWith(href + "/") ? "page" : undefined}>{captions[label]}</Link>);
}

function PublishedLinks({ navigation, ...props }) {
  const captions = { ...labels[props.locale], ...use(navigation) };
  return <NavigationLinks {...props} captions={captions} />;
}

export function SiteFrame({ brand, children, locale, navigation }) {
  const pathname = usePathname();
  const plainPath = localePath("th", pathname || "/");
  const alternate = locale === "th" ? "en" : "th";
  const alternatePath = localePath(alternate, plainPath);
  const t = labels[locale];
  const [theme, changeTheme] = useTheme();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        document.getElementById("site-menu-toggle")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return <>
    <FragmentLink href="#main" className="skip-link">{t.skip}</FragmentLink>
    <header className="site-header container">
      <div className="header-inner">
        {brand}
        <nav className={open ? "main-nav is-open" : "main-nav"} id="site-navigation" aria-label={t.nav}>
          <Suspense fallback={<NavigationLinks captions={t} locale={locale} path={plainPath} close={() => setOpen(false)} />}>
            <PublishedLinks navigation={navigation} locale={locale} path={plainPath} close={() => setOpen(false)} />
          </Suspense>
        </nav>
        <div className="header-actions">
          <a className="language-switch" href={alternatePath} hrefLang={alternate} lang={alternate}
            aria-label={t.switchLanguage} onClick={(event) => {
              if (window.location.hash && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
                event.preventDefault();
                window.location.assign(alternatePath + window.location.hash);
              }
            }}>{alternate.toUpperCase()}</a>
          <button className="theme-toggle" type="button" onClick={changeTheme}
            aria-label={theme === "dark" ? t.light : t.dark} disabled={theme === null}>
            <Sun className="sun-icon" size={19} aria-hidden /><Moon className="moon-icon" size={18} aria-hidden />
          </button>
          <button className="nav-toggle" id="site-menu-toggle" type="button" aria-controls="site-navigation"
            aria-expanded={open} aria-label={open ? t.closeMenu : t.openMenu} onClick={() => setOpen(!open)}>
            {open ? <X size={23} aria-hidden /> : <Menu size={23} aria-hidden />}
          </button>
        </div>
      </div>
    </header>
    <main id="main" className="container" tabIndex={-1}>{children}</main>
    <footer className="site-footer container">
      {brand}
      <nav aria-label={t.footer}>
        <Suspense fallback={<NavigationLinks captions={t} locale={locale} />}>
          <PublishedLinks navigation={navigation} locale={locale} />
        </Suspense>
        <Link href={localePath(locale, "/ai-express")}>AI Express</Link>
      </nav>
      <Link href={localePath(locale, "/privacy")}>{t.privacy}</Link>
    </footer>
  </>;
}
