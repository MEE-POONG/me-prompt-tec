import { cache } from "react";

const fallback = {
  company: null, projects: [], people: [], contributors: [], cohorts: [], latest_cohort_id: null,
  cohort_members: [], partners: [], services: [], network_nodes: [], network_edges: [], applications_open: false,
  unavailable: true,
};

const fetchSite = cache(async () => {
  const origin = process.env.COMPANY_API_ORIGIN ?? "http://127.0.0.1:4319";
  try {
    const response = await fetch(`${origin}/api/public/site`, {
      cache: "no-store", signal: AbortSignal.timeout(4500),
    });
    if (response.ok) return await response.json();
  } catch {}
  return fallback;
});

export const getSite = cache(async (locale = "th") => {
  const data = await fetchSite();
  if (locale !== "en") return data;
  const translate = (item) => item && {
    ...item,
    ...Object.fromEntries(Object.entries(item.english || {}).filter(([, value]) => value)),
  };
  const translateRole = (item) => ({ ...item, role: item.role_en || item.role });
  return {
    ...data, company: translate(data.company), projects: data.projects.map(translate),
    people: data.people.map(translate), cohorts: data.cohorts.map(translate), partners: data.partners.map(translate),
    services: data.services?.map(translate) ?? [],
    network_nodes: data.network_nodes.map(translate),
    contributors: data.contributors.map(translateRole), cohort_members: data.cohort_members.map(translateRole),
    network_edges: data.network_edges.map((edge) => ({ ...edge, label: edge.label_en || edge.label })),
  };
});

export function projectsForPeople(data, people) {
  const peopleIds = new Set(people.map((person) => person.id));
  const projects = new Set(data.contributors
    .filter((item) => peopleIds.has(item.person_id))
    .map((item) => item.project_id));
  return data.projects.filter((project) => projects.has(project.id));
}

export function cohortPeople(data, cohort) {
  const people = new Map(data.people.map((person) => [person.id, person]));
  return data.cohort_members.filter((item) => item.cohort_id === cohort.id)
    .map((item) => ({ ...people.get(item.person_id), cohortRole: item.role }));
}

export function formatDate(date, locale) {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date));
}
