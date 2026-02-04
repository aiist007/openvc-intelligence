import Link from 'next/link';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Cache for 10 minutes to avoid hitting DB limit with N+1 queries
// 中文说明：设置 10 分钟缓存，避免 N+1 查询对数据库造成过大压力
export const revalidate = 600; 

type Article = {
  id: string;
  title: string;
  url: string;
  published_at: string | null;
};

type SourceWithArticles = {
  id: string;
  name: string;
  articles: Article[];
};

export default async function FeedPage() {
  const supabase = createSupabaseServerClient();

  // 1. Get all active sources
  const { data: sources, error: sourceError } = await supabase
    .from('sources')
    .select('id, name')
    .eq('is_active', true);

  if (sourceError) {
    return (
      <div className="p-8 text-red-600">
        Error loading sources / 加载数据源失败: {sourceError.message}
      </div>
    );
  }

  // 2. Fetch recent articles for all active sources in a single query
  // 中文说明：通过单个查询获取所有活跃源的近期文章，显著提高加载速度，避免 N+1 查询导致的超时
  const { data: allArticles, error: articleError } = await supabase
    .from('articles')
    .select('id, title, url, published_at, source_id')
    .in('source_id', (sources || []).map(s => s.id))
    .order('published_at', { ascending: false });

  if (articleError) {
    console.error('Error loading articles:', articleError);
  }

  // 3. Group articles by source and take top 5 for each
  const articlesBySource = (allArticles || []).reduce((acc, article) => {
    if (!acc[article.source_id]) acc[article.source_id] = [];
    if (acc[article.source_id].length < 5) {
      acc[article.source_id].push(article);
    }
    return acc;
  }, {} as Record<string, Article[]>);

  // 4. Combine and sort
  const sourcesWithArticles: SourceWithArticles[] = (sources || []).map(source => ({
    ...source,
    articles: articlesBySource[source.id] || [],
  }));

  // 5. Sort sources by their latest article date (newest first)
  sourcesWithArticles.sort((a, b) => {
    const dateA = a.articles[0]?.published_at;
    const dateB = b.articles[0]?.published_at;
    
    if (dateA && dateB) {
      return new Date(dateB).getTime() - new Date(dateA).getTime();
    }
    if (dateA && !dateB) return -1;
    if (!dateA && dateB) return 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto w-full max-w-5xl px-4 py-10">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">OpenVC Sources / 消息源</h1>
            <p className="mt-1 text-sm text-zinc-600">
              Tracking {sources?.length ?? 0} active sources. Sorted by latest article.
              <br />
              <span className="text-zinc-500">追踪 {sources?.length ?? 0} 个活跃源。按最新文章时间排序。</span>
            </p>
          </div>
          <Link
            href="/chat"
            className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-medium hover:bg-zinc-50 transition-colors"
          >
            Ask AI Assistant / 询问 AI 助手
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-2">
          {sourcesWithArticles.map((source) => (
            <div 
              key={source.id} 
              className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm"
            >
              <div className="border-b border-zinc-100 bg-zinc-50/50 px-4 py-3">
                <h2 className="font-semibold text-zinc-900 truncate" title={source.name}>
                  {source.name}
                </h2>
              </div>
              
              <div className="flex-1 p-0">
                {source.articles.length > 0 ? (
                  <ul className="divide-y divide-zinc-100">
                    {source.articles.map((article) => (
                      <li key={article.id} className="group relative transition-colors hover:bg-zinc-50">
                        <a
                          href={article.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block px-4 py-3"
                        >
                          <div className="text-sm font-medium leading-snug text-zinc-800 group-hover:text-blue-600">
                            {article.title}
                          </div>
                          {article.published_at && (
                            <div className="mt-1 text-xs text-zinc-400">
                              {new Date(article.published_at).toLocaleDateString(undefined, {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric'
                              })}
                            </div>
                          )}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="p-4 text-sm text-zinc-400 italic text-center">
                    No articles indexed yet / 暂无文章
                  </div>
                )}
              </div>
              
              {source.articles.length >= 5 && (
                <div className="border-t border-zinc-100 bg-zinc-50 px-4 py-2 text-center">
                  <span className="text-xs text-zinc-400">Showing latest 5 / 显示最新 5 篇</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
