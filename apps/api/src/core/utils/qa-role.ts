/**
 * Roles are free-text names typed by an Admin ("Sr. QA Engineer", "Software Tester"), so a tester is recognised by name.
 * It only widens what somebody may read in a project they already belong to. Keep in sync with the web's `isQaRoleName`.
 */
export function isQaRoleName(name: string | null | undefined): boolean {
  const text = (name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return /(^| )(qa|tester|test engineer|quality assurance|quality analyst)( |$)/.test(text);
}
