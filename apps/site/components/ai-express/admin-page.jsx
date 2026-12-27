import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { localePath } from "../../lib/i18n.mjs";
import Admin from "./admin.jsx";
import "./ai-express.css";

export const metadata = { title: "ผู้ดูแล AI Express", robots: { index: false, follow: false } };

export default function ExpressAdminPage({ locale }) {
  return <div className="aix aix-admin" lang="th">
    <div className="aix-breadcrumb">
      <Link href={localePath(locale, "/ai-express")} className="text"><ArrowLeft aria-hidden /> กลับไป AI Express</Link>
    </div>
    <Admin />
  </div>;
}
