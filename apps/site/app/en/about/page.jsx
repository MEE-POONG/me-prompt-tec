import AboutPage, { aboutMetadata } from "../../../components/about-page.jsx";

export const metadata = aboutMetadata("en");

export default function Page() {
  return <AboutPage locale="en" />;
}
