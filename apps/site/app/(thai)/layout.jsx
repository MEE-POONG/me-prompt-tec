import RootLayout, { siteMetadata } from "../../components/root-layout.jsx";

export const dynamic = "force-dynamic";
export const generateMetadata = () => siteMetadata("th");

export default function Layout({ children }) {
  return <RootLayout locale="th">{children}</RootLayout>;
}
