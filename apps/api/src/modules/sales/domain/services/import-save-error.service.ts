/**
 * What the user reads when a row could not be saved. A message of the database or of the program (it can hold file
 * paths and code) is never shown; only our own short messages are.
 */
export function saveErrorMessage(err: unknown): string {
  const own = err instanceof Error && !/^(Prisma|TypeError|RangeError|ReferenceError|SyntaxError)/.test(err.name) && !err.name.includes('Prisma');
  if (own && err.message.trim() !== '' && !/[\r\n]|invocation|prisma/i.test(err.message)) return err.message.slice(0, 250);
  return 'This row could not be saved. Check its values and import it again.';
}
