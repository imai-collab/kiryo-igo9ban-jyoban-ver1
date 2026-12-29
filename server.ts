import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.use(express.json({ limit: '512kb' }));

interface CoachRequestBody {
  mode?: string;
  phase?: string;
  turn?: 'B' | 'W';
  moveCount?: number;
  lessonTitle?: string;
  lessonPrinciple?: string;
  recentMoves?: Array<{ moveNumber: number; color: string; coord: string | null }>;
  suggestedCoords?: string[];
  difficulty?: string;
}

const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
const aiClient = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(aiClient) });
});

app.post('/api/coach', async (req, res) => {
  if (!aiClient) {
    res.status(200).json({
      configured: false,
      reason: 'missing_key',
      message: 'APIキーが未設定のため、内蔵の定石辞書・ルールベース評価で解説します。',
    });
    return;
  }

  const body = (req.body || {}) as CoachRequestBody;
  const recentMoves = Array.isArray(body.recentMoves) ? body.recentMoves.slice(-24) : [];
  const movesText = recentMoves
    .map((m) => `${m.moveNumber}.${m.color === 'B' ? '黒' : '白'}:${m.coord ?? 'パス'}`)
    .join(', ');

  const phaseText = typeof body.phase === 'string' ? body.phase : '布石';
  const turnText = body.turn === 'W' ? '白番' : '黒番';
  const difficultyText = body.difficulty === 'elementary' ? '初級' : '入門';
  const lessonContext = body.lessonTitle
    ? `練習テーマ：「${body.lessonTitle}」（ポイント：${body.lessonPrinciple ?? ''}）`
    : '自由練習モード';

  const fallbackCoords = Array.isArray(body.suggestedCoords)
    ? body.suggestedCoords.filter((c): c is string => typeof c === 'string').slice(0, 3)
    : [];

  const prompt = [
    `あなたは優しい日本の囲碁インストラクターです。対象者は${difficultyText}レベルの初心者です。`,
    `現在のフェーズ：${phaseText}`,
    `現在の手番：${turnText}（手数：${Number(body.moveCount || 0)}手）`,
    lessonContext,
    `直近の手順：${movesText || 'まだ打たれていません（初手）'}`,
    fallbackCoords.length > 0 ? `参考の大場候補：${fallbackCoords.join(', ')}` : '',
    '9路盤です。座標はA-J（Iを除く）と1-9の標準囲碁座標を使って、次の1手の考え方を短く具体的に日本語で教えてください。',
    '9路盤では天元（E5）が最有力の手の一つで、隅同士が近く序盤から接触やサバキが始まる点、二間開きより一間トビやコスミが好形になりやすい点など9路盤ならではの距離感を踏まえて助言してください。',
    '専門用語を使う時は括弧で簡単な意味を添え、1〜2文ずつ簡潔にまとめてください。',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const interaction = await aiClient.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        '囲碁初心者向けの丁寧で簡潔なコーチとして回答する。威圧感なく、9路盤における中央（天元）・隅・辺の優先度、石の間隔とつながり、次の要所の3観点を大切にする。指定されたJSONスキーマのみを返す。',
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: '短い見出し（20〜35文字）' },
            reasoning: { type: 'string', description: '次の1手の考え方の要点（2文以内）' },
            priorityAdvice: { type: 'string', description: '隅→辺→中央の観点からの助言（1〜2文）' },
            shapeAdvice: { type: 'string', description: '石の間隔・つながり・サバキの観点からの助言（1〜2文）' },
            bigPointAdvice: { type: 'string', description: '定石後の大場への展開ヒント（1〜2文）' },
            suggestedCoords: {
              type: 'array',
              items: { type: 'string' },
              description: 'おすすめの座標（最大3つ、例: ["E5","F6"]）',
            },
          },
          required: [
            'headline',
            'reasoning',
            'priorityAdvice',
            'shapeAdvice',
            'bigPointAdvice',
            'suggestedCoords',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('Empty model response');
    }
    const parsed = JSON.parse(rawText) as {
      headline: string;
      reasoning: string;
      priorityAdvice: string;
      shapeAdvice: string;
      bigPointAdvice: string;
      suggestedCoords: string[];
    };

    res.json({
      configured: true,
      source: 'gemini',
      phase: phaseText,
      headline: parsed.headline,
      reasoning: parsed.reasoning,
      priorityAdvice: parsed.priorityAdvice,
      shapeAdvice: parsed.shapeAdvice,
      bigPointAdvice: parsed.bigPointAdvice,
      suggestedCoords: Array.isArray(parsed.suggestedCoords)
        ? parsed.suggestedCoords.slice(0, 3)
        : fallbackCoords,
    });
  } catch (err) {
    console.error('[coach] Gemini API error:', err instanceof Error ? err.message : err);
    res.status(200).json({
      configured: false,
      reason: 'upstream_error',
      message: '現在AI解説に接続できないため、内蔵のルールベース解説を表示します。',
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
