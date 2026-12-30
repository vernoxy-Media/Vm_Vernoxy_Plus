import { ArgumentsHost, HttpException, Logger } from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';

function run(exception: unknown) {
  const response = { status: jest.fn().mockReturnThis(), setHeader: jest.fn().mockReturnThis(), json: jest.fn() };
  const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ method: 'POST', url: '/x' }) }) };
  new GlobalExceptionFilter().catch(exception, host as unknown as ArgumentsHost);
  return response.json.mock.calls[0][0];
}

describe('GlobalExceptionFilter', () => {
  let log: jest.SpyInstance;
  beforeEach(() => (log = jest.spyOn(Logger.prototype, 'error').mockImplementation()));
  afterEach(() => log.mockRestore());

  it('logs the real error behind a hidden 500, and does not send it to the person', () => {
    const cause = new Error('Server has closed the connection.');
    const body = run(new HttpException({ detail: 'Unexpected error' }, 500, { cause }));
    expect(log).toHaveBeenCalledWith('[POST] /x - Error: Server has closed the connection.', cause.stack);
    expect(JSON.stringify(body)).not.toContain('closed the connection');
    expect(body.detail).toBe('Unexpected error');
  });

  it('does not log a 4xx', () => {
    run(new HttpException('nope', 400));
    expect(log).not.toHaveBeenCalled();
  });
});
