import { InferenceMode, Schema, ThinkingLevel } from 'firebase/ai';
import type { FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import { executeHybridCloudGeneration } from './cloudBridge';
import type { GadgetSpec } from './gadgetSpec';
import { stripJsonCodeFences } from './localNanoRuntime';

const ACCENT_PALETTE = ['#10B981', '#F59E0B', '#38BDF8'] as const;

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildFallbackGeometricIconSvg(title: string, subtitle = ''): string {
  const seed = hashString(`${title}|${subtitle}`);
  const primary = ACCENT_PALETTE[seed % ACCENT_PALETTE.length];
  const secondary = ACCENT_PALETTE[(seed + 1) % ACCENT_PALETTE.length];
  const variant = seed % 3;

  const centerMotif =
    variant === 0
      ? `<rect x="136" y="136" width="240" height="240" rx="48" fill="none" stroke="${primary}" stroke-width="22"/>
         <path d="M196 256 L238 298 L322 214" fill="none" stroke="${secondary}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>`
      : variant === 1
        ? `<polygon points="256,120 384,194 384,318 256,392 128,318 128,194" fill="none" stroke="${primary}" stroke-width="20" stroke-linejoin="round"/>
           <circle cx="256" cy="256" r="46" fill="${secondary}" fill-opacity="0.22" stroke="${secondary}" stroke-width="18"/>`
        : `<rect x="128" y="148" width="256" height="216" rx="34" fill="none" stroke="${primary}" stroke-width="20"/>
           <line x1="176" y1="216" x2="336" y2="216" stroke="${secondary}" stroke-width="18" stroke-linecap="round"/>
           <line x1="176" y1="268" x2="292" y2="268" stroke="${primary}" stroke-width="18" stroke-linecap="round"/>
           <circle cx="332" cy="306" r="18" fill="${secondary}"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect x="16" y="16" width="480" height="480" rx="112" fill="#0D0F14" stroke="#272C3A" stroke-width="12"/>
  <circle cx="256" cy="256" r="176" fill="${primary}" fill-opacity="0.07"/>
  ${centerMotif}
</svg>`;
}

export function sanitizeGeneratedSvg(rawSvg: string, fallbackTitle: string): string {
  const trimmed = rawSvg.trim();
  const svgMatch = /<svg[\s\S]*<\/svg>/i.exec(trimmed);
  if (!svgMatch) {
    return buildFallbackGeometricIconSvg(fallbackTitle);
  }

  let svg = svgMatch[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<image\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/\p{Extended_Pictographic}/gu, '');

  if (!/xmlns=/i.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox=/i.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg viewBox="0 0 512 512"');
  }
  return svg;
}

export async function generateGadgetVectorIconSvg(
  gadget: Pick<GadgetSpec, 'title' | 'subtitle'> & { id?: string },
  cfg: FrontendEnv = getEffectiveEnv()
): Promise<{ svgMarkup: string; source: 'ai' | 'fallback' }> {
  const responseSchema = Schema.object({
    properties: {
      svgMarkup: Schema.string({
        description:
          'Complete standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"> vector icon markup',
      }),
    },
  });

  const systemInstruction = [
    'You are a precision macOS / Linear app icon vector designer.',
    'Return ONLY JSON with property "svgMarkup" containing a valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">.',
    'Rules:',
    '1. Base plate: dark slate #0D0F14 rounded square (x="16" y="16" width="480" height="480" rx="112" stroke="#272C3A").',
    '2. Palette ONLY: emerald #10B981, amber #F59E0B, sky #38BDF8, crisp white/zinc strokes. ZERO neon purple or pink gradients.',
    '3. Clean geometric paths, circles, lines, and rects representing the utility. ZERO <text>, ZERO emojis, ZERO <script>, ZERO external <image> URLs.',
  ].join('\n');

  const prompt = `Design a 512x512 vector app icon for:\nTitle: ${gadget.title}\nPurpose: ${gadget.subtitle}`;

  try {
    const res = await executeHybridCloudGeneration({
      taskType: 'generate_svg_icon',
      prompt,
      systemInstruction,
      responseJsonSchema: JSON.parse(JSON.stringify(responseSchema)) as Record<string, unknown>,
      gadgetId: gadget.id,
      cfg,
      buildFirebaseParams: (modelId) => ({
        mode: InferenceMode.ONLY_IN_CLOUD,
        inCloudParams: {
          model: modelId,
          systemInstruction,
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        },
      }),
    });

    const parsed = JSON.parse(stripJsonCodeFences(res.text)) as { svgMarkup?: string };
    if (parsed?.svgMarkup && parsed.svgMarkup.includes('<svg')) {
      return {
        svgMarkup: sanitizeGeneratedSvg(parsed.svgMarkup, gadget.title),
        source: 'ai',
      };
    }
  } catch {
    // Graceful local geometric SVG fallback when offline or unconfigured
  }

  return {
    svgMarkup: buildFallbackGeometricIconSvg(gadget.title, gadget.subtitle),
    source: 'fallback',
  };
}
