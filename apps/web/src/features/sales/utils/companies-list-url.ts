/**
 * Remembers where the person was in the Company Database (page, tab, search, sort), for this browser tab,
 * so "Back" from a company goes to that same page instead of page 1.
 */
const KEY = 'vp:companies:list-url';
const DEFAULT_URL = '/sales/companies';

export function rememberCompaniesListUrl(url: string): void {
  try {
    sessionStorage.setItem(KEY, url);
  } catch {
    /* storage blocked: Back simply opens the first page */
  }
}

export function companiesListUrl(): string {
  try {
    const saved = sessionStorage.getItem(KEY);
    // Only ever a Company Database address of this app
    return saved && saved.startsWith(DEFAULT_URL) && !saved.startsWith('//') ? saved : DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
}

/** The order of the list the person came from, so a company page can step to the previous / next company. */
export interface CompaniesNav {
  /** The exact list request (filters, search, sort, page size), without the page. */
  params: Record<string, unknown>;
  /** Company ids of the list page that was seen, in order. */
  ids: number[];
  page: number;
  totalPages: number;
  limit: number;
  total: number;
}

const NAV_KEY = 'vp:companies:list-nav';

export function rememberCompaniesNav(nav: CompaniesNav): void {
  try {
    sessionStorage.setItem(NAV_KEY, JSON.stringify(nav));
  } catch {
    /* storage blocked: the previous / next buttons simply do not show */
  }
}

export function companiesNav(): CompaniesNav | null {
  try {
    const raw = sessionStorage.getItem(NAV_KEY);
    if (!raw) return null;
    const nav = JSON.parse(raw) as CompaniesNav;
    return Array.isArray(nav.ids) && typeof nav.page === 'number' && nav.params && typeof nav.params === 'object' ? nav : null;
  } catch {
    return null;
  }
}

/** Points the remembered list address at another page (after stepping across a page edge). */
export function rememberCompaniesListPage(page: number): void {
  const url = new URL(companiesListUrl(), window.location.origin);
  if (page > 1) url.searchParams.set('page', String(page));
  else url.searchParams.delete('page');
  rememberCompaniesListUrl(url.pathname + url.search);
}
