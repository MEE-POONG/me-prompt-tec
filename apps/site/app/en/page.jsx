import Home from "../../components/home-page.jsx";

export default async function Page({ searchParams }) {
  const { view } = await searchParams;
  return <Home locale="en" staticView={view === "2d"} />;
}
