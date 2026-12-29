import * as nodemailer from 'nodemailer';
import { SmtpMailAdapter } from './smtp-mail.adapter';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const blocked = Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT', command: 'CONN' });
const refused = Object.assign(new Error('Invalid login'), { code: 'EAUTH', command: 'AUTH PLAIN' });
const person = { officeEmail: 'New.Person@vernoxy.com', employeeName: 'New Person', temporaryPassword: 'x', loginUrl: 'https://pulse.test/' };

describe('SmtpMailAdapter welcome email', () => {
  const before = { ...process.env };
  let sendMail: Record<number, jest.Mock>;

  const adapter = (host: string, port: number) => {
    Object.assign(process.env, { SMTP_HOST: host, SMTP_PORT: String(port), SMTP_USER: 'login', SMTP_PASS: 'key' });
    const mail = new SmtpMailAdapter();
    (mail as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    return mail;
  };

  beforeEach(() => {
    sendMail = { 587: jest.fn().mockRejectedValue(blocked), 2525: jest.fn().mockResolvedValue({}) };
    (nodemailer.createTransport as jest.Mock).mockImplementation(({ port }) => ({ sendMail: sendMail[port] }));
  });
  afterEach(() => {
    process.env = { ...before };
  });

  it('moves to port 2525 when the host blocks 587, and stays there', async () => {
    const mail = adapter('smtp-relay.brevo.com', 587);
    await expect(mail.sendWelcomeCredentials(person)).resolves.toEqual({ sent: true });
    await mail.sendWelcomeCredentials(person);
    expect(sendMail[587]).toHaveBeenCalledTimes(1);
    expect(sendMail[2525]).toHaveBeenCalledTimes(2);
    expect(sendMail[2525].mock.calls[0][0].html).toContain('https://pulse.test/forgot-password?email=new.person%40vernoxy.com');
  });

  it('sends every email that was waiting when the port turned out to be blocked', async () => {
    const mail = adapter('smtp-relay.brevo.com', 587);
    const all = await Promise.all([1, 2, 3].map(() => mail.sendWelcomeCredentials(person)));
    expect(all).toEqual([{ sent: true }, { sent: true }, { sent: true }]);
  });

  it('reports a refused login instead of saying the email was sent, and does not try another port', async () => {
    sendMail[587].mockRejectedValue(refused);
    await expect(adapter('smtp-relay.brevo.com', 587).sendWelcomeCredentials({ ...person, personalEmail: 'me@home.com' })).resolves.toEqual({ sent: false });
    expect(sendMail[587]).toHaveBeenCalledTimes(1);
    expect(sendMail[2525]).not.toHaveBeenCalled();
  });

  it('leaves the port of other mail servers alone', async () => {
    await expect(adapter('smtp.gmail.com', 587).sendWelcomeCredentials(person)).resolves.toEqual({ sent: false });
    expect(sendMail[2525]).not.toHaveBeenCalled();
  });
});
