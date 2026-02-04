export type SourceType = 'rss' | 'website';

export type SourceConfig = {
  name: string;
  type: SourceType;
  url: string;
};

// Seed list for MVP. You can add/remove sources freely.
// 中文说明：MVP 先用少量高质量 RSS 源，后续再扩展到网站抓取。
export const DEFAULT_SOURCES: SourceConfig[] = [
  {
    name: 'a16z',
    type: 'rss',
    url: 'https://a16z.com/feed/',
  },
  {
    name: 'Sequoia',
    type: 'rss',
    url: 'https://www.sequoiacap.com/feed/',
  },
  {
    name: 'First Round Review',
    type: 'rss',
    url: 'https://review.firstround.com/rss',
  },
  {
    name: 'Hacker News',
    type: 'rss',
    url: 'https://news.ycombinator.com/rss',
  },
];
