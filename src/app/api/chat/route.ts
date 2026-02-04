import { NextResponse } from 'next/server';
import { createSupabaseServerClient, createSupabaseServiceClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const maxDuration = 90;

interface Article {
  id: string;
  title: string;
  url: string;
  published_at: string | null;
  summary?: string | null;
  content?: string | null;
  similarity?: number;
}

function generateId() {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

async function* streamOpenAIToAISDK(openAIStream: ReadableStream): AsyncGenerator<string, void, void> {
  const reader = openAIStream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let hasSentEnd = false;
  let finished = false;
  const partId = generateId();

  yield `data: {"type":"text-start","id":"${partId}"}\n\n`;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const dataStr = line.slice(6);
        if (dataStr === '[DONE]') {
          finished = true;
          break;
        }
        try {
          const data = JSON.parse(dataStr);
          const choice = data.choices?.[0];
          const delta = choice?.delta?.content;
          const finishReason = choice?.finish_reason;

          if (delta) {
            const escapedDelta = delta
              .replace(/\\/g, '\\\\')
              .replace(/"/g, '\\"')
              .replace(/\n/g, '\\n')
              .replace(/\r/g, '\\r')
              .replace(/\t/g, '\\t');
            yield `data: {"type":"text-delta","id":"${partId}","delta":"${escapedDelta}"}\n\n`;
          }

          if (finishReason && !hasSentEnd) {
            yield `data: {"type":"text-end","id":"${partId}"}\n\n`;
            hasSentEnd = true;
          }
        } catch (e) {}
      }
    }
    if (finished) break;
  }

  if (!hasSentEnd) {
    yield `data: {"type":"text-end","id":"${partId}"}\n\n`;
  }
}

export async function POST(req: Request) {
  let body;
  try {
    body = await req.json();
  } catch (e) {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const messages = (body?.messages ?? []) as Array<{role: string; parts?: Array<{type: string; text?: string}>}>;
  
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  
  let lastUserText = '';
  
  if (lastUser?.parts && Array.isArray(lastUser.parts)) {
    const textPart = lastUser.parts.find((p) => p.type === 'text');
    if (textPart && 'text' in textPart) {
      lastUserText = textPart.text || '';
    }
  }
  
  if (!lastUserText) {
    lastUserText = (lastUser as { text?: string; content?: string }).text || (lastUser as { text?: string; content?: string }).content || '';
  }

  if (!lastUserText) {
    return NextResponse.json({ error: 'Missing user message' }, { status: 400 });
  }

  const apiKey = process.env.OPENAI_API_KEY || '';
  const baseURL = process.env.OPENAI_BASE_URL || '';
  const embeddingModel = process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small';
  
  if (!apiKey || !baseURL) {
    return NextResponse.json({ error: 'API not configured' }, { status: 500 });
  }

  // 预处理查询：扩展常见缩写和别名，提高搜索准确性
  // 中文说明：映射常见别名到特定的消息源 ID，实现硬过滤
  let searchText = lastUserText;
  let filterSourceId = null;

  const sourceMapping: Record<string, string> = {
    'YC': '5cfd5575-08ee-4ff5-ad08-e7a5b13a073c',
    'Hacker News': '5cfd5575-08ee-4ff5-ad08-e7a5b13a073c',
    'a16z': '71c845be-68a0-4448-9909-3b6931aaf8a9',
    'Andreessen Horowitz': '71c845be-68a0-4448-9909-3b6931aaf8a9',
    'Sequoia': '606918d2-c187-4d76-b95f-7393f78319c6',
    'Accel': 'db8b7d9d-13c4-420e-a7c9-a1adaa4a87c0',
  };

  for (const [alias, id] of Object.entries(sourceMapping)) {
    const regex = new RegExp(`\\b${alias}\\b`, 'i');
    if (regex.test(searchText)) {
      filterSourceId = id;
      // 仍然保留 YC Hacker News 的扩展，以增强 embedding 效果
      if (alias === 'YC' && !/hacker\s*news/i.test(searchText)) {
        searchText = searchText.replace(/\bYC\b/gi, 'YC Hacker News');
      }
      break;
    }
  }

  const embUrl = baseURL.endsWith('/v1') ? `${baseURL}/embeddings` : `${baseURL}/v1/embeddings`;
  const embRes = await fetch(embUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({ model: embeddingModel, input: searchText }),
  });

  if (!embRes.ok) {
    return NextResponse.json({ error: 'Embedding failed' }, { status: 500 });
  }

  const embJson = await embRes.json();
  const embedding = embJson.data?.[0]?.embedding || [];

  if (embedding.length === 0) {
    return NextResponse.json({ error: 'No embedding generated' }, { status: 500 });
  }

  // Use Service Client for better reliability in internal API
  const supabase = createSupabaseServiceClient();
  const { data: searchResults } = await supabase.rpc('search_articles', {
    query_embedding: embedding,
    match_threshold: 0.1,
    match_count: 50,
    filter_days: 365,
  });

  // 混合检索：如果识别到特定消息源，且用户要求"最新"或"最近"，则直接获取该源的最新文章
  // 中文说明：语义搜索对"最新3篇"这类带有明确数量和时间要求的查询效果较差，这里通过硬查补全
  let articles: Article[] = (searchResults as Article[]) || [];

  const hybridTriggers = /\b(最近|最新|latest|recent)\b/i.test(lastUserText) || /\d+/.test(lastUserText);

  if (filterSourceId && hybridTriggers) {
    const { data: latestArticles } = await supabase
      .from('articles')
      .select('id, title, summary, content, url, published_at, sentiment')
      .eq('source_id', filterSourceId)
      .order('published_at', { ascending: false })
      .limit(10);
    
    if (latestArticles && latestArticles.length > 0) {
      // 合并并去重，保留最新文章在最前面
      const seenUrls = new Set(latestArticles.map((a: Article) => a.url));
      const otherArticles = articles.filter((a: Article) => !seenUrls.has(a.url));
      articles = [...(latestArticles as Article[]).map((a: Article) => ({ ...a, similarity: 1.0 })), ...otherArticles];
    }
  }

  const context = articles
    .map((a, i) => {
      const date = a.published_at ? new Date(a.published_at).toISOString().slice(0, 10) : 'unknown';
      let mainText = a.summary?.trim() || a.content?.trim() || '(no content available)';
      
      // Truncate if too long (max 1500 chars per article to stay within context limits)
      if (mainText.length > 1500) {
        mainText = mainText.substring(0, 1500) + '...';
      }

      // Use standard markdown link format in context to encourage model to use it
      return `文章${i+1}: [${a.title}](${a.url}) (${date})\n${mainText}`;
    })
    .join('\n\n---\n\n');

  const chatModel = process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini';
  const chatUrl = baseURL.endsWith('/v1') ? `${baseURL}/chat/completions` : `${baseURL}/v1/chat/completions`;
  
  const systemPrompt = `你是VC投资分析师。基于以下提供的参考文章信息回答用户问题。

任务要求：
1. **尽力回答**：利用参考文章中提供的任何片段（标题、摘要或正文）来回答问题。即便信息不完整，也请基于已有信息进行总结。
2. **针对性处理**：
   - 融资问题：提取公司、金额、轮次、投资方等信息
   - 文章分析：基于提供的文章片段总结核心观点。如果片段太短，可以说明"根据摘要，该文章主要讨论..."
   - 趋势分析：归纳共同主题或洞察
3. **引用规范**：必须使用 Markdown 链接格式 [文章标题](URL) 标注来源
4. **诚实反馈**：如果参考文章列表中完全没有提到用户询问的内容（比如搜 YC 却只返回了 a16z 的文章），才说明未找到相关内容

重要规则：
- **关于"YC"**：用户提到的"YC"指的是 Hacker News 源
- **不要拒绝回答**：只要参考文章中有相关的标题或片段，就不要说"未找到相关内容"
- 如果文章只有标题和链接，请列出这些文章并说明这是最新收录的标题

参考文章（共${articles.length}篇）：
${context}`;

  const chatRes = await fetch(chatUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: chatModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: lastUserText }
      ],
      stream: true,
    }),
  });

  if (!chatRes.ok) {
    const errorText = await chatRes.text();
    console.error('Chat API failed:', errorText);
    return NextResponse.json({ error: 'Chat API failed' }, { status: 500 });
  }

  const { body: openAIStream } = chatRes;
  
  const readable = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      try {
        for await (const chunk of streamOpenAIToAISDK(openAIStream!)) {
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });

  return new NextResponse(readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
