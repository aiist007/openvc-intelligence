# OpenVC - 科技与风险投资情报平台

OpenVC 是一个集成了 VC 博客聚合、科技新闻追踪以及基于 RAG（检索增强生成）技术的智能 AI 助手的开源项目。

## 🌟 核心功能

-   **多源聚合**：自动抓取 a16z, Sequoia, Accel, Hacker News 等知名风投和科技媒体的最新内容。
-   **智能搜索**：利用 OpenAI Embedding 实现跨语言、跨语义的高精度搜索。
-   **AI 对话助手**：基于 Vercel AI SDK 构建的投资分析师助手，能够针对收录的文章进行深度总结、融资信息提取和趋势分析。
-   **混合检索**：结合了向量搜索和精确的消息源硬过滤（如 "YC" 自动映射到 Hacker News），确保回答的专业性和准确性。
-   **实时 Feed**：按最新更新时间排序的消息流，直观展现行业动态。

## 🛠️ 技术栈

-   **框架**: [Next.js 15 (App Router)](https://nextjs.org/)
-   **数据库 & 向量搜索**: [Supabase](https://supabase.com/) (PostgreSQL + pgvector)
-   **AI 模型**: [OpenAI GPT-4o-mini](https://openai.com/) & `text-embedding-3-small`
-   **AI SDK**: [Vercel AI SDK](https://sdk.vercel.ai/)
-   **抓取与处理**: RSS Parser
-   **样式**: Tailwind CSS

## 🚀 快速开始

### 1. 克隆项目

```bash
git clone https://github.com/[your-username]/openvc.git
cd openvc
```

### 2. 环境配置

在项目根目录创建 `.env.local` 文件，并填入以下必要信息：

```env
# Supabase 配置
NEXT_PUBLIC_SUPABASE_URL=你的_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=你的_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=你的_supabase_service_role_key

# OpenAI 配置
OPENAI_API_KEY=你的_openai_api_key
OPENAI_BASE_URL=https://api.openai.com/v1 # 或你的代理地址
OPENAI_CHAT_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small

# 抓取配置
CRON_SECRET=自定义抓取校验密钥
```

### 3. 安装依赖

```bash
npm install
# 或者使用 pnpm
pnpm install
```

### 4. 初始化数据库

在 Supabase 的 SQL Editor 中执行 `supabase/schema.sql` 中的脚本，创建必要的表、函数和向量索引。

### 5. 启动开发服务器

```bash
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000) 即可访问。

## 📁 目录结构

-   `src/app/api/chat`: AI 对话接口逻辑，包含 RAG 检索
-   `src/app/api/cron/ingest`: 自动化内容抓取接口
-   `src/app/feed`: 消息源资讯流页面
-   `src/app/chat`: AI 助手对话页面
-   `src/lib/ingestion`: 核心抓取与清洗逻辑
-   `supabase/`: 数据库 Schema 定义

## 🛡️ 安全说明

本代码库不包含任何私钥或敏感信息。在使用时，请确保：
1. 不要将 `.env.local` 提交到仓库。
2. 在部署到生产环境（如 Vercel）时，务必通过环境变量界面配置密钥。

## 📄 开源协议

MIT
