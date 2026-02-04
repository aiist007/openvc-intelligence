import Parser from 'rss-parser';

export type RssArticle = {
  url: string;
  title: string;
  content: string;
  author?: string;
  publishedAt?: string;
};

const parser = new Parser({
  timeout: 25_000,
});

export async function fetchRssArticles(feedUrl: string, limit = 30): Promise<RssArticle[]> {
  const feed = await parser.parseURL(feedUrl);

  const items = (feed.items ?? []).slice(0, limit);
  const articles: RssArticle[] = [];

  for (const item of items) {
    const url = item.link;
    const title = item.title;
    if (!url || !title) continue;

    const rawContent =
      // rss-parser fields vary by feed
      (typeof item.content === 'string' && item.content) ||
      (typeof item['content:encoded'] === 'string' && (item['content:encoded'] as string)) ||
      (typeof item.contentSnippet === 'string' && item.contentSnippet) ||
      '';

    articles.push({
      url,
      title,
      content: rawContent,
      author: (item.creator as string | undefined) || item.author || undefined,
      publishedAt: item.isoDate || item.pubDate || undefined,
    });
  }

  return articles;
}
