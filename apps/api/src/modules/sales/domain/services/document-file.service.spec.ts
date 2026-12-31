import { availabilityProblem, channelProblem, inspectDocumentFile, MAX_DOCUMENT_BYTES } from './document-file.service';

const MB = 1024 * 1024;
const pdf = Buffer.from('%PDF-1.7\nhello');

describe('document file rules', () => {
  it('detects the type from the content', () => {
    expect(inspectDocumentFile('Brochure.PDF', pdf)).toEqual({ file_name: 'Brochure.PDF', mime_type: 'application/pdf', file_type: 'PDF', file_size: pdf.length });
    expect(inspectDocumentFile('a.png', Buffer.from('\x89PNG\r\n\x1a\n....', 'latin1'))).toMatchObject({ file_type: 'Image' });
    expect(inspectDocumentFile('a.mp4', Buffer.from('....ftypisom'))).toMatchObject({ file_type: 'Video', mime_type: 'video/mp4' });
    expect(inspectDocumentFile('a.docx', Buffer.from('PK\x03\x04rest', 'latin1'))).toMatchObject({ file_type: 'Other' });
  });

  it('refuses what is empty, too big, not allowed or renamed', () => {
    expect(inspectDocumentFile('a.pdf', Buffer.alloc(0))).toEqual({ error: 'The file is empty.' });
    expect(inspectDocumentFile('a.pdf', Buffer.concat([pdf, Buffer.alloc(MAX_DOCUMENT_BYTES)]))).toHaveProperty('error', expect.stringContaining('25 MB'));
    for (const name of ['page.html', 'logo.svg', 'setup.exe', 'noextension', 'x.constructor']) {
      expect(inspectDocumentFile(name, pdf)).toHaveProperty('error', expect.stringContaining('not allowed'));
    }
    expect(inspectDocumentFile('photo.jpg', pdf)).toHaveProperty('error', expect.stringContaining('not a real .jpg'));
  });

  it('knows the limits of each channel', () => {
    expect(channelProblem({ file_name: 'a.pdf', file_size: 20 * MB }, 'Email')).toContain('Too big for an email');
    expect(channelProblem({ file_name: 'a.pdf', file_size: 20 * MB }, 'WhatsApp')).toBeNull();
    expect(channelProblem({ file_name: 'a.jpg', file_size: 6 * MB }, 'WhatsApp')).toContain('5 MB');
    expect(channelProblem({ file_name: 'a.webp', file_size: 10 }, 'WhatsApp')).toContain('.webp');
    expect(availabilityProblem({ file_name: 'a.webp', file_size: 10 }, 'Email')).toBeNull();
    expect(availabilityProblem({ file_name: 'a.webp', file_size: 10 }, 'Both')).toContain('WhatsApp');
  });
});
