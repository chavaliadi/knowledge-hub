import { Router } from 'express';
import { getSupabaseClient } from '../lib/supabase';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { Response } from 'express';
import { getEmbedding } from '../lib/gemini';
import {
  computeRerankScores,
  isRerankerEnabled,
  isRerankerReady,
  waitForReranker,
} from '../lib/reranker';
import { selectTopChunks } from '../lib/rerankSelection';
import { ragChatPromptTemplate } from '../lib/prompts';
import { formatSseData, sendSseError } from '../lib/sse';
import { validate } from '../middleware/validate';
import { chatBodySchema } from '../lib/schemas/chat';
import { escapeLikeWildcards } from '../lib/sanitize';
import { logger } from '../lib/logger';
import { getErrorMessage } from '../lib/errors';
import type { EntryRow, MatchChunkRow } from '../types/db';

interface KeywordChunkRow {
  id: string;
  entry_id: string;
  user_id: string;
  chunk_index: number;
  content: string;
}

interface ChatCandidate {
  chunk_id: string;
  entry_id: string;
  content: string;
  title: string;
  type: string;
  url: string | null;
}

interface ChatParentEntry {
  id: string;
  title: string;
  type: string;
  url: string | null;
}

const router = Router();

import type { SupportedGroqModel } from '../lib/llm';

/**
 * Stable Groq model ID for primary streaming chat.
 * Using openai/gpt-oss-120b (GA) — verified against Groq's live model list.
 * Note: The SSE failover below only covers pre-stream failures (Groq returns non-2xx
 * before any data is read). Mid-stream failures (after partial tokens are already sent
 * to the client) are not recoverable — the user will see a truncated response.
 */
const GROQ_STREAM_MODEL: SupportedGroqModel = 'openai/gpt-oss-120b';

// POST /chat - RAG endpoint returning SSE stream of response
router.post('/', validate({ body: chatBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const t0 = Date.now();
  let firstTokenLogged = false;
  const { message } = req.body;

  const groqKey = process.env.GROQ_API_KEY || '';
  const geminiKey = process.env.GEMINI_API_KEY || '';
  if (!groqKey && !geminiKey) {
    res.status(500).json({
      error: 'No LLM provider is configured. Set GROQ_API_KEY and/or GEMINI_API_KEY.',
    });
    return;
  }

  // Set SSE Headers and flush immediately so the client receives headers before retrieval/reranking
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable proxy buffering for Nginx if deployed
  res.flushHeaders();

  try {
    const supabase = getSupabaseClient(req.headers.authorization);

    // 1. Generate embedding for query
    let queryEmbedding: number[];
    try {
      queryEmbedding = await getEmbedding(message);
    } catch (embedErr: unknown) {
      logger.error('Failed to compute chat query embedding', { err: embedErr });
      sendSseError(res, 'Failed to compute query embedding.');
      return;
    }

    const { data: matchedChunks, error: rpcError } = await supabase.rpc('match_chunks', {
      query_embedding: queryEmbedding,
      match_threshold: 0.01, // low threshold to capture broad matches
      match_count: 30,
    });

    if (rpcError) {
      logger.error('RPC match_chunks failed for chat', { message: rpcError.message });
      sendSseError(res, `Similarity database search failed: ${rpcError.message}`);
      return;
    }

    let keywordChunks: KeywordChunkRow[] = [];
    try {
      const searchStr = `%${escapeLikeWildcards(message)}%`;
      const { data: kwData, error: keywordErr } = await supabase
        .from('entry_chunks')
        .select('id, entry_id, user_id, chunk_index, content')
        .eq('user_id', req.user!.id)
        .ilike('content', searchStr)
        .limit(15);
      
      if (!keywordErr && kwData) {
        keywordChunks = kwData as KeywordChunkRow[];
      }
    } catch (kwErr: unknown) {
      logger.error('Keyword pool retrieval failed for chat', { err: kwErr });
    }

    // Deduplicate pool
    const uniqueChunksMap = new Map<string, MatchChunkRow>();
    ((matchedChunks || []) as MatchChunkRow[]).forEach((c) => uniqueChunksMap.set(c.id, c));
    keywordChunks.forEach((c) => {
      if (!uniqueChunksMap.has(c.id)) {
        uniqueChunksMap.set(c.id, {
          id: c.id,
          entry_id: c.entry_id,
          user_id: c.user_id,
          chunk_index: c.chunk_index,
          content: c.content,
          similarity: 0
        });
      }
    });

    const pool = Array.from(uniqueChunksMap.values());

    let topCandidates: ChatCandidate[] = [];
    const uniqueParentEntries: ChatParentEntry[] = [];

    if (pool.length > 0) {
      // 3. Rerank the pool using Cross-Encoder when enabled and ready (never block on download)
      const { selected: selectedChunks } = await selectTopChunks(pool, {
        query: message,
        topK: 5,
        isEnabled: isRerankerEnabled,
        isReady: isRerankerReady,
        waitUntilReady: waitForReranker,
        scoreDocuments: computeRerankScores,
        timeoutMs: 3000,
      });

      // Fetch parent entries for selected chunks
      const parentEntryIds = Array.from(new Set(selectedChunks.map(c => c.entry_id)));
      const { data: parentEntries, error: fetchError } = await supabase
        .from('entries')
        .select('id, title, type, url')
        .in('id', parentEntryIds);

      if (fetchError) {
        logger.error('Failed to populate parent entries for chat', { message: fetchError.message });
        sendSseError(res, 'Failed to retrieve populated matches from database.');
        return;
      }

      const typedParents = (parentEntries || []) as Pick<EntryRow, 'id' | 'title' | 'type' | 'url'>[];

      // Format candidates
      const mappedCandidates: ChatCandidate[] = selectedChunks.map((chunk) => {
        const parent = typedParents.find((p) => p.id === chunk.entry_id);
        return {
          chunk_id: chunk.id,
          entry_id: chunk.entry_id,
          content: chunk.content,
          title: parent?.title || 'Untitled Note',
          type: parent?.type || 'note',
          url: parent?.url || null
        };
      });

      // Deduplicate parent entries for UI citations list
      const uniqueEntriesMap = new Map<string, ChatParentEntry>();
      mappedCandidates.forEach((c) => {
        if (!uniqueEntriesMap.has(c.entry_id)) {
          uniqueEntriesMap.set(c.entry_id, {
            id: c.entry_id,
            title: c.title,
            type: c.type,
            url: c.url
          });
        }
      });
      uniqueParentEntries.push(...Array.from(uniqueEntriesMap.values()));
      topCandidates = mappedCandidates;
    }

    // Send citations structure to client first
    const citations = uniqueParentEntries.map((entry, idx) => ({
      index: idx + 1,
      id: entry.id,
      title: entry.title,
      type: entry.type,
      url: entry.url
    }));
    res.write(formatSseData({ citations }));

    // 4. Construct RAG context prompt using chunk level sources
    let formattedContext = '';
    if (topCandidates.length > 0) {
      formattedContext = topCandidates.map((cand) => {
        const citationIndex = uniqueParentEntries.findIndex(e => e.id === cand.entry_id) + 1;
        return `[Source #${citationIndex}]\nTitle: ${cand.title}\nType: ${cand.type}\nContent: ${cand.content}\n${cand.url ? `URL: ${cand.url}` : ''}`;
      }).join('\n\n');
    } else {
      formattedContext = 'No relevant notes or bookmarks were found in the database matching this query.';
    }

    // Format system prompt using LangChain ChatPromptTemplate
    const formattedPromptMessages = await ragChatPromptTemplate.formatMessages({
      context: formattedContext,
      question: message
    });
    const systemPrompt = (formattedPromptMessages[0]?.content as string) || '';

    // 5. Stream via Groq (primary) with pre-stream fallback to Gemini 2.5 Flash
    let groqResponse: globalThis.Response | null = null;
    let useGemini = false;
    let groqAttempted = false;

    if (groqKey) {
      groqAttempted = true;
      const groqUrl = 'https://api.groq.com/openai/v1/chat/completions';
      const groqBody = {
        model: GROQ_STREAM_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message },
        ],
        temperature: 0.2,
        stream: true,
      };

      try {
        groqResponse = await fetch(groqUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${groqKey}`,
          },
          body: JSON.stringify(groqBody),
        });

        if (!groqResponse.ok) {
          const status = groqResponse.status;
          if (status === 400 || status === 403) {
            logger.error('Groq client error in chat stream', { status });
            sendSseError(res, `Groq client error (HTTP ${status}).`);
            return;
          }
          logger.warn(`Groq stream returned HTTP ${status}; falling back to Gemini pre-stream.`);
          useGemini = true;
        }
      } catch (err: unknown) {
        logger.error('Groq stream request failed; falling back to Gemini', { err });
        useGemini = true;
      }
    } else {
      useGemini = true;
    }

    if (useGemini) {
      if (!geminiKey) {
        sendSseError(res, 'Groq stream failed and GEMINI_API_KEY fallback is not configured.');
        return;
      }

      logger.info(
        `Chat SSE streaming via Gemini (${groqAttempted ? 'fallback' : 'primary'}, gemini-2.5-flash).`
      );
      const geminiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse';
      const requestBody = {
        contents: [
          {
            role: 'user',
            parts: [{ text: message }],
          },
        ],
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
      };

      const geminiResponse = await fetch(geminiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify(requestBody),
      });

      if (!geminiResponse.ok) {
        logger.error('Gemini stream API failed', { status: geminiResponse.status });
        sendSseError(res, `LLM stream failed (HTTP ${geminiResponse.status}).`);
        return;
      }

      if (!geminiResponse.body) {
        sendSseError(res, 'Gemini response body stream is missing.');
        return;
      }

      const reader = geminiResponse.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6).trim();
            if (jsonStr) {
              try {
                const parsedData = JSON.parse(jsonStr);
                const textChunk = parsedData.candidates?.[0]?.content?.parts?.[0]?.text || '';
                if (textChunk) {
                  if (!firstTokenLogged) {
                    logger.debug('Chat SSE first token (Gemini)', { ms: Date.now() - t0 });
                    firstTokenLogged = true;
                  }
                  res.write(formatSseData({ text: textChunk }));
                }
              } catch {
                // Ignore parser issues
              }
            }
          }
        }
      }

      if (buffer && buffer.startsWith('data: ')) {
        const jsonStr = buffer.slice(6).trim();
        try {
          const parsedData = JSON.parse(jsonStr);
          const textChunk = parsedData.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (textChunk) {
            firstTokenLogged = true;
            res.write(formatSseData({ text: textChunk }));
          }
        } catch {}
      }
    } else {
      if (!groqResponse || !groqResponse.body) {
        sendSseError(res, 'Groq response body stream is missing.');
        return;
      }

      logger.info(`Chat SSE streaming via Groq (primary, ${GROQ_STREAM_MODEL}).`);
      const reader = groqResponse.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const cleanedLine = line.trim();
          if (cleanedLine.startsWith('data: ')) {
            const jsonStr = cleanedLine.slice(6).trim();
            if (jsonStr === '[DONE]') {
              break;
            }
            if (jsonStr) {
              try {
                const parsedData = JSON.parse(jsonStr);
                const textChunk = parsedData.choices?.[0]?.delta?.content || '';
                if (textChunk) {
                  if (!firstTokenLogged) {
                    logger.debug('Chat SSE first token (Groq)', { ms: Date.now() - t0 });
                    firstTokenLogged = true;
                  }
                  res.write(formatSseData({ text: textChunk }));
                }
              } catch {
                // Ignore parsing errors
              }
            }
          }
        }
      }
    }

    if (!firstTokenLogged) {
      sendSseError(res, 'Model stream ended without generating a response.');
      return;
    }

    if (!res.writableEnded) {
      res.write(formatSseData({ done: true }));
      res.end();
    }
  } catch (err: unknown) {
    logger.error('Chat endpoint crashed', { err });
    try {
      sendSseError(res, 'Internal server error occurred.');
    } catch {}
  }
});

export default router;
