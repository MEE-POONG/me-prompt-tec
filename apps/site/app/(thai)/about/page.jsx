import AboutPage, { aboutMetadata } from "../../../components/about-page.jsx";

export const metadata = aboutMetadata("th");

export default function Page() {
  return <AboutPage locale="th" />;
}
