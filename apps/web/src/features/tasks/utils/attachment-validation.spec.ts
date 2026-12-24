import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ISSUE_ATTACHMENTS,
  MAX_ISSUE_FILE_BYTES,
  formatFileSize,
  isImageMime,
  isPdfMime,
  normalizeLegacyBugAttachment,
  validateAttachmentFile,
} from './attachment-validation';

describe('attachment-validation helpers', () => {
  it('accepts valid images, PDFs, and Office docs within 25 MB', () => {
    assert.deepEqual(
      validateAttachmentFile({ name: 'shot.png', size: 1024, type: 'image/png' }, 0),
      { ok: true },
    );
    assert.deepEqual(
      validateAttachmentFile({ name: 'spec.pdf', size: 2048, type: 'application/pdf' }, 19),
      { ok: true },
    );
    assert.equal(isImageMime('image/jpeg'), true);
    assert.equal(isImageMime('image/svg+xml'), false);
    assert.equal(isPdfMime('application/pdf'), true);
  });

  it('rejects empty files, >25 MB files, SVG/HTML, and >20 attachments', () => {
    assert.equal(
      validateAttachmentFile({ name: 'empty.txt', size: 0, type: 'text/plain' }, 0).ok,
      false,
    );
    assert.equal(
      validateAttachmentFile({ name: 'huge.zip', size: MAX_ISSUE_FILE_BYTES + 1, type: 'application/zip' }, 0).ok,
      false,
    );
    assert.equal(
      validateAttachmentFile({ name: 'xss.svg', size: 500, type: 'image/svg+xml' }, 0).ok,
      false,
    );
    assert.equal(
      validateAttachmentFile({ name: 'page.html', size: 500, type: 'text/html' }, 0).ok,
      false,
    );
    assert.equal(
      validateAttachmentFile({ name: 'extra.png', size: 500, type: 'image/png' }, MAX_ISSUE_ATTACHMENTS).ok,
      false,
    );
  });

  it('formats sizes and normalizes legacy bug attachment URLs', () => {
    assert.equal(formatFileSize(512), '512 B');
    assert.equal(formatFileSize(1536), '1.5 KB');
    assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
    assert.equal(normalizeLegacyBugAttachment(null), null);
    assert.deepEqual(
      normalizeLegacyBugAttachment('/files/legacy/old%20shot.png'),
      { name: 'old shot.png', url: '/files/legacy/old%20shot.png' },
    );
  });
});
