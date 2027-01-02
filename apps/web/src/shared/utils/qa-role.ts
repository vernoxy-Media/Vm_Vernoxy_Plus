/** A tester, recognised by the free-text role name. Keep in sync with `isQaRoleName` in the API (core/utils/qa-role.ts). */
export function isQaRoleName(name: string | null | undefined): boolean {
  const text = (name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return /(^| )(qa|tester|test engineer|quality assurance|quality analyst)( |$)/.test(text);
}
