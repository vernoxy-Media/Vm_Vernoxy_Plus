/**
 * Nature of Business choices for the company form. The Admin links each one to an Industry in Master Data;
 * one that is not linked is offered for every industry.
 */
export interface NatureMasters {
  nature_of_business?: string[];
  /** Nature of business -> the industries it belongs to. */
  nature_industry_map?: Record<string, string[]>;
}

export const natureFitsIndustry = (masters: NatureMasters, nature: string, industry?: string | null): boolean => {
  const chosen = (industry ?? '').trim();
  const industries = masters.nature_industry_map?.[nature];
  return !chosen || !industries || industries.includes(chosen);
};

/** What to offer for an industry. The saved value stays selectable, so editing an old company never wipes it. */
export function naturesFor(masters: NatureMasters, industry?: string | null, current?: string | null): string[] {
  const own = (masters.nature_of_business ?? []).filter((n) => natureFitsIndustry(masters, n, industry));
  const value = (current ?? '').trim();
  return value && !own.includes(value) ? [value, ...own] : own;
}

/** The industry to fill in when a nature of business belongs to exactly one. */
export const industryOfNature = (masters: NatureMasters, nature?: string | null): string | null => {
  const industries = masters.nature_industry_map?.[(nature ?? '').trim()];
  return industries?.length === 1 ? (industries[0] ?? null) : null;
};
