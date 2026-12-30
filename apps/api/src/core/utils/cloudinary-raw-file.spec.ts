import { EventEmitter } from 'events';
import * as https from 'https';
import { v2 as cloudinary } from 'cloudinary';
import { openCloudinaryRawFile } from './cloudinary-raw-file';

jest.mock('https');

const answers = (...codes: number[]) => {
  const asked: string[] = [];
  (https.get as jest.Mock).mockReset().mockImplementation((url: string, cb: (res: unknown) => void) => {
    asked.push(url);
    cb({ statusCode: codes[asked.length - 1], resume: jest.fn() });
    return new EventEmitter();
  });
  return asked;
};

describe('openCloudinaryRawFile', () => {
  beforeAll(() => cloudinary.config({ cloud_name: 'demo', api_key: 'key', api_secret: 'secret' }));

  it('reads an ordinary file from its normal address', async () => {
    const asked = answers(200);
    expect(await openCloudinaryRawFile('pulse/messenger/1/a.png')).toHaveProperty('stream');
    expect(asked).toHaveLength(1);
  });

  it('reads a PDF through the download API when the normal address refuses it', async () => {
    const asked = answers(401, 200);
    expect(await openCloudinaryRawFile('pulse/messenger/1/a.pdf')).toHaveProperty('stream');
    expect(asked[1]).toContain('api.cloudinary.com');
    expect(asked[1]).toContain('/raw/download');
  });

  it('reports the refusal when neither works', async () => {
    answers(401, 404);
    expect(await openCloudinaryRawFile('pulse/messenger/1/gone.pdf')).toEqual({ status: 404 });
  });
});
