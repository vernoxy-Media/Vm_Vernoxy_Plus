import { AuthService } from './auth.service';

describe('AuthService.forgotPassword', () => {
  const setup = (sendOtp: jest.Mock) => {
    const employee = { emp_id: 7, email: 'known@example.com', status: 'Active', deleted_at: null };
    const service = new AuthService(
      { findByEmail: async (email: string) => (email === employee.email ? employee : null) } as any,
      {} as any,
      { countCodesInLastHour: async () => 0, replaceOpenCodeWithNew: async () => undefined } as any,
      { createEvent: async () => undefined } as any,
      {} as any,
      {} as any,
      { generateCode: () => '482913', hashCode: () => 'hash' } as any,
      { sendOtp } as any,
      { now: () => new Date('2026-12-31T06:00:00Z') } as any,
      {} as any,
    );
    return service;
  };

  it('emails the code and never returns it', async () => {
    const sendOtp = jest.fn().mockResolvedValue(undefined);
    const answer = await setup(sendOtp).forgotPassword('Known@Example.com');
    expect(sendOtp).toHaveBeenCalledWith('known@example.com', '482913', 'password_reset');
    expect(Object.keys(answer)).toEqual(['message']);
    expect(JSON.stringify(answer)).not.toContain('482913');
  });

  it.each([
    ['fails', () => Promise.reject(new Error('mail server down'))],
    ['never answers', () => new Promise(() => undefined)],
  ])('answers the same for a known and an unknown email when the mail server %s', async (_name, send) => {
    const service = setup(jest.fn(send));
    expect(await service.forgotPassword('known@example.com')).toEqual(await service.forgotPassword('nobody@example.com'));
  });
});
