import { PDFParse } from 'pdf-parse';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  STORAGE_BUCKET,
  isAllowedAttachmentType,
  isWithinAttachmentSizeLimit,
} from './storageSecurity';
import { logger } from './logger';
import type { StorageDownloadClient } from '../types/db';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

function extractGeminiCandidateText(result: unknown): string {
  if (!result || typeof result !== 'object') return '';
  const candidates = (result as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return '';
  const content = (candidates[0] as { content?: { parts?: unknown } } | undefined)?.content;
  const parts = content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return '';
  const text = (parts[0] as { text?: unknown } | undefined)?.text;
  return typeof text === 'string' ? text : '';
}

/**
 * Downloads a file from Supabase Storage and extracts text content from it.
 * - Enforces allow-list MIME/extension and max 10 MB limit before calling pdf-parse or Gemini OCR.
 * - PDFs: Extracted locally using pdf-parse PDFParse class (v2 syntax).
 * - Images: OCR/transcription performed using Google's multimodal Gemini-2.5-flash API.
 * - Others: Returns an empty string without invoking parsers.
 */
export async function extractTextFromAttachment(
  supabaseClient: StorageDownloadClient,
  filePath: string,
  mimeType: string,
  fileName: string
): Promise<string> {
  try {
    if (!isAllowedAttachmentType(mimeType, fileName)) {
      logger.warn('Skipping attachment extraction for disallowed type', { mimeType });
      return '';
    }

    const normalizedMime = (mimeType || '').trim().toLowerCase();
    const isPdf = normalizedMime === 'application/pdf' || (!normalizedMime && fileName.toLowerCase().endsWith('.pdf'));
    const isImage =
      normalizedMime.startsWith('image/') &&
      (ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(normalizedMime);

    if (!isPdf && !isImage) {
      return '';
    }

    const { data: blob, error: downloadError } = await supabaseClient.storage
      .from(STORAGE_BUCKET)
      .download(filePath);

    if (downloadError || !blob) {
      logger.error('Failed to download attachment for extraction', { message: downloadError?.message || 'Empty response blob' });
      return '';
    }

    if (typeof blob.size === 'number' && !isWithinAttachmentSizeLimit(blob.size)) {
      logger.warn('Skipping oversized attachment extraction', { sizeBytes: blob.size, maxBytes: MAX_ATTACHMENT_BYTES });
      return '';
    }

    const arrayBuffer = await blob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!isWithinAttachmentSizeLimit(buffer.length)) {
      logger.warn('Skipping oversized downloaded attachment buffer', { sizeBytes: buffer.length, maxBytes: MAX_ATTACHMENT_BYTES });
      return '';
    }

    if (isPdf) {
      try {
        const uint8Array = new Uint8Array(buffer);
        const parser = new PDFParse({ data: uint8Array });
        const parsedPdf = await parser.getText();
        await parser.destroy();
        logger.debug('Extracted text from PDF attachment', { chars: (parsedPdf.text || '').length });
        return parsedPdf.text || '';
      } catch (pdfErr: unknown) {
        logger.error('Local PDF parsing failed', { err: pdfErr });
        return '';
      }
    }

    if (isImage) {
      const apiKey = process.env.GEMINI_API_KEY || GEMINI_API_KEY;
      if (!apiKey) {
        logger.warn('GEMINI_API_KEY is missing; skipping image OCR.');
        return '';
      }

      const base64Data = buffer.toString('base64');
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

      const prompt = `Analyze this image uploaded to a developer knowledge base. Extract all text/code from it. If the image is a diagram, chart, or system architecture schematic, provide a detailed description of the components and relationship flow as well. Output only the extracted text and diagram descriptions, with no conversational introduction or filler.`;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: prompt,
                },
                {
                  inlineData: {
                    mimeType: mimeType,
                    data: base64Data,
                  },
                },
              ],
            },
          ],
        }),
      });

      if (!response.ok) {
        logger.error('Gemini image OCR request failed', { status: response.status });
        return '';
      }

      const result: unknown = await response.json();
      const extractedText = extractGeminiCandidateText(result);
      logger.debug('Extracted text from image via Gemini OCR', { chars: extractedText.length });
      return extractedText;
    }

    return '';
  } catch (err: unknown) {
    logger.error('Attachment text extraction failed', { err });
    return '';
  }
}
