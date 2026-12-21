import ContentPage, { contentMetadata } from "../../../components/content-page.jsx";

export const generateMetadata = ({ params }) => contentMetadata({ params, locale: "en" });

export default function Page({ params }) {
  return <ContentPage params={params} locale="en" />;
}
