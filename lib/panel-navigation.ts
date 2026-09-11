export const panelSectionPaths = {
  dashboard: "/",
  contacts: "/contactos",
  audiences: "/audiencias",
  templates: "/plantillas",
  transactional: "/transaccionales",
  campaigns: "/campanas",
  reports: "/informes",
  deliverability: "/entregabilidad",
  operations: "/operaciones",
  settings: "/ajustes",
} as const;

export type PanelSection = keyof typeof panelSectionPaths;

const sectionBySlug = new Map(
  Object.entries(panelSectionPaths)
    .filter(([, path]) => path !== "/")
    .map(([section, path]) => [path.slice(1), section as PanelSection]),
);

export function panelPath(section: PanelSection) {
  return panelSectionPaths[section];
}

export function panelSectionFromSlug(slug: string) {
  return slug === "suscriptores" ? "contacts" : sectionBySlug.get(slug) ?? null;
}

export function panelSectionFromPathname(pathname: string) {
  const normalized = `/${pathname.split("?")[0].split("#")[0]}`
    .replace(/\/{2,}/g, "/")
    .replace(/\/$/, "") || "/";
  if (normalized === "/") return "dashboard" as const;
  const parts = normalized.slice(1).split("/");
  if (parts.length === 2 && ["contactos","suscriptores"].includes(parts[0]) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parts[1])) return "contacts";
  return parts.length === 1 ? panelSectionFromSlug(parts[0]) : null;
}
