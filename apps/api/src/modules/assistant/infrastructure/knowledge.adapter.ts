import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { KbArticlesService } from '../../knowledge-base/public-api';
import type { KbArticle, KnowledgePort, PersonRecord } from '../application/ports';

/** Words too common to look for, and the signed-in person themselves. */
const SKIP = new Set(['me', 'howmany', 'when', 'who', 'why', 'help', 'search', 'today', 'create', 'apply', 'change', 'start', 'stop', 'company', 'employee']);
const plain = (html: string) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

@Injectable()
export class KnowledgeAdapter implements KnowledgePort {
  constructor(
    private readonly articles: KbArticlesService,
    private readonly prisma: PrismaService,
  ) {}

  async search(terms: string[], person: PersonRecord, limit: number): Promise<KbArticle[]> {
    const wanted = terms.filter((t) => t.length >= 3 && !SKIP.has(t)).slice(0, 4);
    if (!wanted.length) return [];
    // The Knowledge Base's own list decides which articles this person may read
    const lists = await Promise.all(wanted.map((search) => this.articles.listArticles({ search, status: 'PUBLISHED', limit: 20 } as never, person)));
    const allowed = new Map<number, { article_id: number; code: string }>();
    for (const l of lists) for (const a of l.data) if (a.live_version) allowed.set(a.live_version.version_id, { article_id: a.article_id, code: a.article_code });
    if (!allowed.size) return [];

    const versions = await this.prisma.kb_article_versions.findMany({
      where: { version_id: { in: [...allowed.keys()] } },
      select: { version_id: true, title: true, summary: true, content: true },
    });
    const today = versions.map((v) => {
      const title = v.title.toLowerCase();
      const text = plain(`${v.summary ?? ''}\n${v.content ?? ''}`);
      const body = text.toLowerCase();
      // The list also matches drafts, so only words in the published text count
      const inTitle = wanted.filter((w) => title.includes(w)).length;
      const inBody = wanted.filter((w) => body.includes(w)).length;
      return { ...allowed.get(v.version_id)!, version_id: v.version_id, title: v.title, text, title_match: inTitle > 0, points: inTitle * 3 + inBody };
    });
    return today
      .filter((a) => a.points > 0)
      .sort((a, b) => b.points - a.points || a.article_id - b.article_id)
      .slice(0, limit)
      .map(({ points: _points, ...a }) => a);
  }
}
