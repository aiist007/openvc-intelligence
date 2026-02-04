'use client';

import { useMemo, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import Link from 'next/link';

function renderTextWithLinks(text: string) {
  // Convert Markdown links [title](url) to HTML links
  const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  
  const parts: { type: 'text' | 'link'; content: string; url?: string }[] = [];
  let lastIndex = 0;
  let match;
  
  while ((match = linkRegex.exec(text)) !== null) {
    // Add text before the link
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }
    // Add the link
    parts.push({ type: 'link', content: match[1], url: match[2] });
    lastIndex = linkRegex.lastIndex;
  }
  
  // Add remaining text
  if (lastIndex < text.length) {
    parts.push({ type: 'text', content: text.slice(lastIndex) });
  }
  
  return (
    <>
      {parts.map((part, i) => 
        part.type === 'link' ? (
          <a 
            key={i} 
            href={part.url} 
            className="text-blue-600 hover:underline"
            target="_blank" 
            rel="noopener noreferrer"
          >
            {part.content}
          </a>
        ) : (
          <span key={i}>{part.content}</span>
        )
      )}
    </>
  );
}

export default function ChatPage() {
  // Setup chat transport
  const transport = useMemo(() => new DefaultChatTransport({ api: '/api/chat' }), []);
  const { messages, sendMessage, status, error, stop, regenerate } = useChat({ transport });
  const [input, setInput] = useState('');

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">OpenVC Chat / 智能助手</h1>
            <p className="mt-1 text-sm text-zinc-600">
              基于过去30天抓取的 VC 博客与科技新闻回答问题
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/"
              className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm hover:bg-zinc-50"
            >
              Feed
            </Link>
            <button
              type="button"
              onClick={() => stop()}
              disabled={!(status === 'submitted' || status === 'streaming')}
              className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm hover:bg-zinc-50 disabled:opacity-40"
            >
              停止
            </button>
            <button
              type="button"
              onClick={() => regenerate()}
              disabled={!(status === 'ready' || status === 'error')}
              className="rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm hover:bg-zinc-50 disabled:opacity-40"
            >
              重新生成
            </button>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-zinc-200 bg-white">
          <div className="max-h-[60vh] overflow-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
                  <span className="font-medium">示例问题：</span>
                  <ul className="mt-2 space-y-1 text-zinc-500">
                    <li>• &quot;最近有哪些 AI Agent 公司获得了融资？&quot;</li>
                    <li>• &quot;过去一个月最大的融资事件有哪些？&quot;</li>
                    <li>• &quot;科技行业有什么投资趋势？&quot;</li>
                  </ul>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((m) => (
                  <div key={m.id} className="space-y-2">
                    <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                      {m.role === 'user' ? '你' : 'AI 助手'}
                    </div>
                    <div className="prose prose-sm prose-zinc max-w-none leading-6 text-zinc-800">
                      {m.parts.map((part, idx) => {
                        if (part.type === 'text') {
                          return (
                            <div key={idx} className="whitespace-pre-wrap">
                              {renderTextWithLinks(part.text)}
                            </div>
                          );
                        }
                        return null;
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error ? (
            <div className="border-t border-zinc-200 px-4 py-3 text-sm text-red-600">
              发生错误: {error.message || 'Unknown error'}
            </div>
          ) : null}

          <form
            className="flex items-center gap-2 border-t border-zinc-200 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              const text = input.trim();
              if (!text || status !== 'ready') return;
              sendMessage({ text });
              setInput('');
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={status !== 'ready'}
              placeholder={status === 'ready' ? '输入问题...' : '生成中...'}
              className="h-11 flex-1 rounded-full border border-zinc-200 bg-white px-4 text-sm outline-none placeholder:text-zinc-400 focus:border-zinc-400 disabled:bg-zinc-50"
            />
            <button
              type="submit"
              disabled={status !== 'ready' || input.trim().length === 0}
              className="h-11 rounded-full bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
            >
              发送
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
