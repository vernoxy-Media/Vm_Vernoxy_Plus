import { saveErrorMessage } from './import-save-error.service';

describe('saveErrorMessage', () => {
  it('shows our own short message', () => {
    expect(saveErrorMessage(new Error('The lead of this company could not be created.'))).toBe('The lead of this company could not be created.');
  });
  it('never shows a technical message of the database or the program', () => {
    const simple = 'This row could not be saved. Check its values and import it again.';
    const prisma = Object.assign(new Error('Invalid `tx.persons.create()` invocation in\n/app/dist/x.js:177'), { name: 'PrismaClientUnknownRequestError' });
    expect(saveErrorMessage(prisma)).toBe(simple);
    expect(saveErrorMessage(new TypeError('x is undefined'))).toBe(simple);
    expect(saveErrorMessage('boom')).toBe(simple);
  });
});
