import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { conversationRef, conversationSlug, fileGroup, linkHref, linkLabel, previewKind, tokenize } from './utils';

describe('messenger utils', () => {
  it('previews only what a browser can show', () => {
    assert.equal(previewKind({ name: 'a.png', mime: 'image/png' }), 'image');
    assert.equal(previewKind({ name: 'a.pdf', mime: '' }), 'pdf');
    assert.equal(previewKind({ name: 'a.MP4', mime: 'application/octet-stream' }), 'video');
    assert.equal(previewKind({ name: 'a.heic', mime: 'image/heic' }), null);
    assert.equal(previewKind({ name: 'a.psd', mime: 'image/vnd.adobe.photoshop' }), null);
    assert.equal(previewKind({ name: 'a.docx', mime: 'application/msword' }), null);
    assert.equal(previewKind(null), null);
  });

  it('groups files for the card icon', () => {
    assert.equal(fileGroup({ name: 'plan.xlsx', mime: '' }), 'sheet');
    assert.equal(fileGroup({ name: 'app.apk', mime: '' }), 'app');
    assert.equal(fileGroup({ name: 'plan.dwg', mime: '' }), 'file');
  });

  it('puts the name in the address and reads the id back', () => {
    const base = { kind: 'direct' as const, name: null, public_id: '0k3f8a1c9d4e2b7' };
    const peer = (name: string) => ({ name }) as never;
    const slug = conversationSlug({ ...base, peer: peer('Priya  Sharma (QA)') });
    assert.equal(slug, 'priya-sharma-qa-0k3f8a1c9d4e2b7');
    assert.equal(conversationRef(slug), '0k3f8a1c9d4e2b7');
    // Names without Latin letters, old links and old numeric links keep working
    assert.equal(conversationSlug({ ...base, peer: peer('प्रिया') }), '0k3f8a1c9d4e2b7');
    assert.equal(conversationRef('0k3f8a1c9d4e2b7'), '0k3f8a1c9d4e2b7');
    assert.equal(conversationRef('12'), '12');
  });

  it('keeps sentence punctuation out of links and mentions as before', () => {
    const links = (t: string) => tokenize(t).filter((x) => x.type === 'link').map((x) => x.value);
    assert.deepEqual(links('See https://a.com/x. Then (https://b.com/c_(d)), www.pulse.in!'), ['https://a.com/x', 'https://b.com/c_(d)', 'www.pulse.in']);
    const text = 'Hi @Priya Sharma see https://a.com, ok';
    assert.equal(tokenize(text).map((x) => x.value).join(''), text);
    assert.deepEqual(tokenize('@priya hello').filter((x) => x.type === 'mention').map((x) => x.value), ['@priya']);
  });

  it('shows short readable links that still open the full address', () => {
    assert.equal(linkLabel('https://www.pulse.in/'), 'pulse.in');
    assert.equal(linkHref('www.pulse.in'), 'https://www.pulse.in');
    const long = linkLabel(`https://docs.google.com/spreadsheets/d/${'x'.repeat(80)}/edit`);
    assert.ok(long.length <= 60 && long.startsWith('docs.google.com/') && long.endsWith('/edit'));
  });
});
