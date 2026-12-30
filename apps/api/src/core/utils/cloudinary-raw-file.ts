import { v2 as cloudinary } from 'cloudinary';
import * as https from 'https';
import type { IncomingMessage } from 'http';

const get = (url: string) =>
  new Promise<IncomingMessage>((resolve, reject) => {
    https.get(url, resolve).on('error', reject);
  });

/**
 * Opens a private ("authenticated") raw file. Cloudinary does not deliver PDF and ZIP files through their normal
 * address unless the account allows it (it answers 401), so such a file is fetched through the download API instead,
 * signed with our key. Gives the last refusal's status when the file could not be read at all.
 */
export async function openCloudinaryRawFile(publicId: string): Promise<{ stream: IncomingMessage } | { status: number }> {
  const options = { resource_type: 'raw', type: 'authenticated' } as const;
  const addresses = [
    () => cloudinary.url(publicId, { ...options, sign_url: true, secure: true }),
    () => cloudinary.utils.private_download_url(publicId, '', { ...options, expires_at: Math.floor(Date.now() / 1000) + 300 }),
  ];
  let status = 0;
  for (const address of addresses) {
    const res = await get(address());
    status = res.statusCode ?? 0;
    if (status >= 200 && status < 300) return { stream: res };
    res.resume(); // drop the error body so the socket is freed
  }
  return { status };
}
