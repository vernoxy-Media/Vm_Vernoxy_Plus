/**
 * Which quotation templates to offer for a service.
 *
 * A template keeps the name of the service it was made for. When that service is later renamed or removed in Master
 * Data, the template would match nothing and could never be picked, so it is offered for every service instead.
 */
export function templatesForService<T extends { service_type: string }>(templates: T[], service: string, services: string[]): T[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const wanted = norm(service);
  if (!wanted) return [];
  const known = new Set(services.map(norm));
  const own = templates.filter((t) => norm(t.service_type) === wanted);
  const withoutService = templates.filter((t) => norm(t.service_type) !== wanted && !known.has(norm(t.service_type)));
  return [...own, ...withoutService];
}
