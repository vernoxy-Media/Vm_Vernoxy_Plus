import { marked } from 'marked';

/** Markdown (with HTML allowed inside it) to HTML. Not safe to show as it is: ArticleBody cleans it first. */
export function markdownToHtml(source: string): string {
  return marked.parse(source, { async: false, gfm: true, breaks: true });
}
