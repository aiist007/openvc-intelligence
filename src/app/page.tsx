import Link from 'next/link';

// Homepage Component
// 中文说明：首页组件，展示应用的主要入口和功能介绍
export default function Home() {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto w-full max-w-4xl px-4 py-14">
        <div className="rounded-3xl border border-zinc-200 bg-white p-8 sm:p-12">
          <div className="flex flex-col gap-6">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs text-zinc-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              OpenVC MVP
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Tech & VC Intelligence
              <br />
              <span className="text-2xl text-zinc-400">科技风险投资情报平台</span>
            </h1>
            <p className="max-w-2xl text-base leading-7 text-zinc-600">
              Aggregate VC blogs + tech news, and chat with a VC Investment AI assistant grounded on your sources.
              <br />
              <span className="text-zinc-500 mt-2 block">
                聚合风投博客与科技新闻，并与基于数据源的VC投资AI助手对话。
              </span>
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href="/feed"
                className="inline-flex h-11 items-center justify-center rounded-full bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-800 transition-colors"
              >
                Open Feed / 浏览资讯
              </Link>
              <Link
                href="/chat"
                className="inline-flex h-11 items-center justify-center rounded-full border border-zinc-200 bg-white px-5 text-sm font-medium hover:bg-zinc-50 transition-colors"
              >
                Open Chat / 开始对话
              </Link>
            </div>

            <div className="mt-6 rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
              Run ingestion (cron): GET <code className="font-mono">/api/cron/ingest</code> with header <code className="font-mono">Authorization: Bearer $CRON_SECRET</code>
              <div className="mt-2 text-zinc-500">
                手动触发抓取: GET <code className="font-mono">/api/cron/ingest</code> (需带上 Bearer Token)
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
