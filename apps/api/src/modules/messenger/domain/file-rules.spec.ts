import { cleanFileName, contentDisposition, resolveMime } from './file-rules';
import { BLOCKED_FILE_EXTENSIONS } from './messenger.types';

describe('messenger file rules', () => {
  it('keeps a useful type and works out a missing or generic one from the extension', () => {
    expect(resolveMime('a.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toContain('wordprocessingml');
    expect(resolveMime('clip.MP4', 'application/octet-stream')).toBe('video/mp4');
    expect(resolveMime('photo.heic', '')).toBe('image/heic');
    expect(resolveMime('drawing.dwg', undefined)).toBe('application/octet-stream');
    expect(resolveMime('a.pdf', 'bad\r\nheader')).toBe('application/pdf');
  });

  it('shortens long names without losing the extension', () => {
    const name = cleanFileName(`${'अ'.repeat(400)}.xlsx`);
    expect(name).toHaveLength(255);
    expect(name.endsWith('.xlsx')).toBe(true);
    expect(cleanFileName('../../etc/pass\u0000wd')).toBe('.._.._etc_passwd');
    expect(cleanFileName('  ')).toBe('file');
  });

  it('sends the real name for Hindi and emoji file names', () => {
    const header = contentDisposition('बिल "मई" 😀.pdf', true);
    expect(header).toMatch(/^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
    expect(decodeURIComponent(header.split("UTF-8''")[1])).toBe('बिल "मई" 😀.pdf');
    expect(() => contentDisposition('broken\ud83d.pdf', false)).not.toThrow();
  });

  it('allows APK but still blocks other program files', () => {
    expect(BLOCKED_FILE_EXTENSIONS).not.toContain('apk');
    expect(BLOCKED_FILE_EXTENSIONS).toEqual(expect.arrayContaining(['exe', 'bat', 'msi', 'ps1', 'jar', 'dll']));
  });
});
