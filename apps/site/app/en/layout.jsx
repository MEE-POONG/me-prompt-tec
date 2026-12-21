import RootLayout, { siteMetadata } from "../../components/root-layout.jsx";

export const dynamic = "force-dynamic";
export const generateMetadata = () => siteMetadata("en");

export default function Layout({ children }) {
  return <RootLayout locale="en">{children}</RootLayout>;
}
