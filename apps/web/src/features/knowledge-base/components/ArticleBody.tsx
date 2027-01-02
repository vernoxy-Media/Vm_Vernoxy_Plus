import React, { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { markdownToHtml } from '../markdown';

/** An article as its readers see it. Scripts and event handlers in the text are removed. */
export const ArticleBody: React.FC<{ content: string }> = ({ content }) => {
  const html = useMemo(() => DOMPurify.sanitize(markdownToHtml(content), { FORBID_TAGS: ['style', 'form'] }), [content]);
  return <div className="kb-article" dangerouslySetInnerHTML={{ __html: html }} />;
};
