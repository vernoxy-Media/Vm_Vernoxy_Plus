import type { AiMessage, AiPort } from '../application/ports';

interface Provider {
  name: string;
  url: string;
  key: string;
  model: string;
  /** Sent along with every question. */
  extra?: Record<string, unknown>;
  /** Not asked again before this time, after it said the limit is reached. */
  restUntil: number;
}

const TIMEOUT_MS = 20_000;

/**
 * Free AI services, tried in order: Cloudflare Workers AI, then Groq. Both speak the OpenAI chat format.
 * Without keys the assistant still answers from its own questions, live data and article search.
 */
export class FreeAiAdapter implements AiPort {
  private readonly providers: Provider[] = [];

  constructor(
    env: Record<string, string | undefined>,
    private readonly warn: (message: string) => void = () => undefined,
  ) {
    const cloudflareModel = env.CLOUDFLARE_AI_MODEL || '@cf/google/gemma-4-26b-a4b-it';
    if (env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_AI_TOKEN) {
      this.providers.push({
        name: 'Cloudflare',
        url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/ai/v1/chat/completions`,
        key: env.CLOUDFLARE_AI_TOKEN,
        model: cloudflareModel,
        // Gemma's long thinking made an answer 7 times slower and 3 times dearer, and no better (26 questions, 2027-01-02)
        extra: cloudflareModel.includes('gemma') ? { chat_template_kwargs: { enable_thinking: false } } : undefined,
        restUntil: 0,
      });
    }
    if (env.GROQ_API_KEY) {
      this.providers.push({
        name: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        key: env.GROQ_API_KEY,
        model: env.GROQ_MODEL || 'openai/gpt-oss-120b',
        restUntil: 0,
      });
    }
  }

  get enabled(): boolean {
    return this.providers.length > 0;
  }

  async complete(messages: AiMessage[]): Promise<string | null> {
    for (const p of this.providers) {
      if (Date.now() < p.restUntil) continue;
      try {
        const res = await fetch(p.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
          body: JSON.stringify({ model: p.model, messages, max_tokens: 1500, temperature: 0.2, ...p.extra }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
          // The question is never written to the log
          this.warn(`${p.name} answered ${res.status}`);
          if (res.status === 429) p.restUntil = Date.now() + Math.min(3600, Number(res.headers.get('retry-after')) || 60) * 1000;
          continue;
        }
        const body = (await res.json()) as { choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }> };
        const text = body.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
        if (text) return text;
        this.warn(`${p.name} gave an empty answer`);
      } catch (e) {
        this.warn(`${p.name} failed: ${(e as Error).name}`);
      }
    }
    return null;
  }
}
