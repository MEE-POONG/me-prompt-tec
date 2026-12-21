import Link from "next/link";
import { PageHeading } from "./content.jsx";
import { labels, localePath } from "../lib/i18n.mjs";

export default function NotFound({ locale }) {
  const t = labels[locale];
  return <div className="inner-page"><PageHeading accent={t.notFound} /><Link className="primary" href={localePath(locale, "/")}>{t.backHome}</Link></div>;
}
