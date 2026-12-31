import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-3.5-flash-lite';
const MAX_LESSON_CHARS = 24000;
const MAX_USER_ANSWER_CHARS = 1200;

let cachedAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

function extractSdkErrorDetails(err: unknown): {
  status: number;
  code: string;
  message: string;
} {
  if (!err || typeof err !== 'object') {
    return { status: 0, code: '', message: String(err ?? '') };
  }
  const obj = err as Record<string, unknown>;
  const status =
    typeof obj.statusCode === 'number'
      ? obj.statusCode
      : typeof obj.status === 'number'
        ? obj.status
        : 0;
  const outerError =
    obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : null;
  const innerError =
    outerError?.error && typeof outerError.error === 'object'
      ? (outerError.error as Record<string, unknown>)
      : null;

  const code =
    typeof innerError?.code === 'string'
      ? innerError.code
      : typeof outerError?.code === 'string'
        ? outerError.code
        : typeof obj.name === 'string'
          ? obj.name
          : '';
  const message =
    typeof innerError?.message === 'string'
      ? innerError.message
      : typeof obj.message === 'string'
        ? obj.message
        : '';

  return { status, code, message };
}

function handleGeminiError(err: unknown, res: Response): void {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage === 'MISSING_API_KEY') {
    res.status(503).json({
      error:
        "La clé API du service intelligent n'est pas encore configurée dans les paramètres de l'application (Settings > Secrets).",
    });
    return;
  }

  const { status, code, message } = extractSdkErrorDetails(err);
  const lower = `${code} ${message}`.toLowerCase();

  console.error(
    `Gemini API error [${status || 'unknown'}] ${code || 'error'}: ${message || rawMessage}`,
  );

  if (
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('api key not valid')
  ) {
    res.status(403).json({
      error:
        'Clé API invalide ou accès refusé. Vérifiez la clé configurée dans Settings > Secrets.',
    });
    return;
  }
  if (
    status === 429 ||
    lower.includes('too_many_requests') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit')
  ) {
    res.status(429).json({
      error:
        'Le quota de requêtes du service intelligent est temporairement atteint. Réessayez dans quelques instants.',
    });
    return;
  }
  if (status === 404 || lower.includes('not_found')) {
    res.status(404).json({
      error: "Le modèle du système intelligent est introuvable. Réessayez plus tard.",
    });
    return;
  }

  res.status(502).json({
    error: "Impossible d'obtenir une réponse du système intelligent pour le moment. Réessayez.",
  });
}

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

interface GeneratedQuestion {
  id: string;
  type: 'mcq' | 'open';
  question: string;
  options: string[];
  correctIndex: number;
  expectedAnswer: string;
  explanation: string;
  sourceExcerpt: string;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// Generate questions strictly grounded in the selected lesson text
app.post('/api/quiz/generate', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const lessonTitle = clampText(body.lessonTitle, 200);
    const subjectName = clampText(body.subjectName, 80) || 'Cours';
    const lessonContent = clampText(body.lessonContent, MAX_LESSON_CHARS);
    const rawMode = clampText(body.mode, 20);
    const mode: 'mcq' | 'open' | 'mixed' =
      rawMode === 'mcq' || rawMode === 'open' || rawMode === 'mixed' ? rawMode : 'mixed';
    const rawDifficulty = clampText(body.difficulty, 20);
    const difficulty: 'facile' | 'moyen' | 'difficile' =
      rawDifficulty === 'facile' || rawDifficulty === 'moyen' || rawDifficulty === 'difficile'
        ? rawDifficulty
        : 'moyen';
    const rawCount = Number(body.count);
    const count = Number.isFinite(rawCount) ? Math.min(10, Math.max(3, Math.round(rawCount))) : 5;

    if (!lessonTitle || lessonContent.length < 40) {
      res.status(400).json({
        error: 'Cette leçon ne contient pas encore assez de texte pour générer des questions.',
      });
      return;
    }

    const ai = getAiClient();

    const modeInstruction =
      mode === 'mcq'
        ? 'Toutes les questions doivent être de type "mcq" (QCM à 4 choix distincts et plausibles, avec exactement une bonne réponse).'
        : mode === 'open'
          ? 'Toutes les questions doivent être de type "open" (questions ouvertes courtes auxquelles l’élève répond avec ses propres mots ; laisse options vide [] et correctIndex à -1).'
          : 'Mélange environ moitié de questions "mcq" (QCM à 4 choix) et moitié de questions "open" (questions ouvertes courtes, avec options vide [] et correctIndex à -1).';

    const difficultyInstruction =
      difficulty === 'facile'
        ? 'Niveau facile : vérifie la compréhension des définitions et faits essentiels directement écrits dans la leçon.'
        : difficulty === 'difficile'
          ? 'Niveau difficile : demande de relier plusieurs notions de la leçon, comparer, appliquer ou analyser finement le cours.'
          : 'Niveau moyen : équilibre entre définitions clés, compréhension et application directe du contenu de la leçon.';

    const prompt = [
      `Matière : ${subjectName}`,
      `Titre de la leçon : ${lessonTitle}`,
      `Consigne de format : ${modeInstruction}`,
      `Consigne de difficulté : ${difficultyInstruction}`,
      `Nombre exact de questions à produire : ${count}`,
      '',
      '--- CONTENU DE LA LEÇON ---',
      lessonContent,
      '--- FIN DU CONTENU ---',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        "Tu es un professeur pédagogue francophone de l'application scolaire DSP DASP. Tu génères des questions de révision UNIQUEMENT à partir du contenu de la leçon fournie, sans jamais inventer de faits extérieurs au texte. Chaque question doit être claire, naturelle, précise et accompagnée d'un court extrait fidèle de la leçon (sourceExcerpt) où se trouve la réponse, ainsi que d'une explication pédagogique concise. Pour les QCM, varie la position de correctIndex (0, 1, 2 ou 3) et propose 4 choix crédibles de longueur proche. Pour les questions ouvertes, mets options à [] et correctIndex à -1.",
      input: prompt,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', description: 'Identifiant court unique (ex: q1, q2).' },
                  type: { type: 'string', enum: ['mcq', 'open'] },
                  question: { type: 'string', description: 'La question posée à l’élève en français.' },
                  options: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '4 choix pour mcq, tableau vide pour open.',
                  },
                  correctIndex: {
                    type: 'integer',
                    description: 'Index 0 à 3 de la bonne réponse pour mcq, -1 pour open.',
                  },
                  expectedAnswer: {
                    type: 'string',
                    description: 'La réponse correcte concise issue de la leçon.',
                  },
                  explanation: {
                    type: 'string',
                    description: 'Explication pédagogique courte basée sur la leçon.',
                  },
                  sourceExcerpt: {
                    type: 'string',
                    description: 'Court passage ou idée clé de la leçon justifiant la réponse.',
                  },
                },
                required: [
                  'id',
                  'type',
                  'question',
                  'options',
                  'correctIndex',
                  'expectedAnswer',
                  'explanation',
                  'sourceExcerpt',
                ],
              },
            },
          },
          required: ['questions'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() || '';
    if (!rawJson) {
      res.status(502).json({
        error: "Le système intelligent n'a retourné aucune question. Réessayez.",
      });
      return;
    }

    const parsed = JSON.parse(rawJson) as { questions?: unknown[] };
    const list = Array.isArray(parsed.questions) ? parsed.questions : [];

    const normalized: GeneratedQuestion[] = list
      .map((item, idx): GeneratedQuestion | null => {
        if (!item || typeof item !== 'object') return null;
        const q = item as Record<string, unknown>;
        const qType: 'mcq' | 'open' = q.type === 'open' ? 'open' : 'mcq';
        const questionText = clampText(q.question, 600);
        if (!questionText) return null;

        const rawOptions = Array.isArray(q.options)
          ? q.options.map((opt) => clampText(opt, 260)).filter(Boolean).slice(0, 4)
          : [];
        const rawIdx = typeof q.correctIndex === 'number' ? Math.round(q.correctIndex) : -1;

        if (qType === 'mcq') {
          if (rawOptions.length < 2 || rawIdx < 0 || rawIdx >= rawOptions.length) {
            return {
              id: clampText(q.id, 30) || `q${idx + 1}`,
              type: 'open',
              question: questionText,
              options: [],
              correctIndex: -1,
              expectedAnswer: clampText(q.expectedAnswer, 500) || rawOptions[0] || '',
              explanation: clampText(q.explanation, 600),
              sourceExcerpt: clampText(q.sourceExcerpt, 350),
            };
          }
          return {
            id: clampText(q.id, 30) || `q${idx + 1}`,
            type: 'mcq',
            question: questionText,
            options: rawOptions,
            correctIndex: rawIdx,
            expectedAnswer: clampText(q.expectedAnswer, 500) || rawOptions[rawIdx],
            explanation: clampText(q.explanation, 600),
            sourceExcerpt: clampText(q.sourceExcerpt, 350),
          };
        }

        return {
          id: clampText(q.id, 30) || `q${idx + 1}`,
          type: 'open',
          question: questionText,
          options: [],
          correctIndex: -1,
          expectedAnswer: clampText(q.expectedAnswer, 500),
          explanation: clampText(q.explanation, 600),
          sourceExcerpt: clampText(q.sourceExcerpt, 350),
        };
      })
      .filter((q): q is GeneratedQuestion => q !== null)
      .slice(0, count);

    if (normalized.length === 0) {
      res.status(502).json({
        error: "Aucune question exploitable n'a pu être générée pour cette leçon.",
      });
      return;
    }

    res.json({ questions: normalized });
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// Evaluate a student's open-ended answer strictly against the lesson text
app.post('/api/quiz/evaluate', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const lessonTitle = clampText(body.lessonTitle, 200);
    const lessonContent = clampText(body.lessonContent, MAX_LESSON_CHARS);
    const question = clampText(body.question, 600);
    const expectedAnswer = clampText(body.expectedAnswer, 600);
    const userAnswer = clampText(body.userAnswer, MAX_USER_ANSWER_CHARS);

    if (!question || !userAnswer) {
      res.status(400).json({
        error: 'Veuillez saisir une réponse avant de valider.',
      });
      return;
    }

    const ai = getAiClient();

    const prompt = [
      `Leçon : ${lessonTitle}`,
      `Question posée : ${question}`,
      `Réponse attendue (issue de la leçon) : ${expectedAnswer}`,
      `Réponse de l'élève : ${userAnswer}`,
      '',
      '--- EXTRAIT DE RÉFÉRENCE DE LA LEÇON ---',
      lessonContent,
      '--- FIN ---',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        "Tu es un professeur bienveillant et exigeant de DSP DASP qui corrige la réponse écrite d'un élève en français. Évalue uniquement par rapport à la leçon et à la réponse attendue. Accepte les formulations personnelles et synonymes corrects. Attribue un score de 0 à 100 (isCorrect = true si score >= 65). Donne un feedback court, encourageant et précis (1 à 3 phrases) et une correction concise.",
      input: prompt,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            isCorrect: { type: 'boolean' },
            score: { type: 'integer', description: 'Score entier entre 0 et 100.' },
            feedback: {
              type: 'string',
              description: 'Commentaire pédagogique court et constructif en français.',
            },
            correction: {
              type: 'string',
              description: 'Formulation idéale courte basée sur la leçon.',
            },
          },
          required: ['isCorrect', 'score', 'feedback', 'correction'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() || '';
    if (!rawJson) {
      res.status(502).json({ error: "Impossible d'évaluer la réponse pour le moment." });
      return;
    }

    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const score =
      typeof parsed.score === 'number'
        ? Math.min(100, Math.max(0, Math.round(parsed.score)))
        : parsed.isCorrect
          ? 85
          : 25;
    const isCorrect = typeof parsed.isCorrect === 'boolean' ? parsed.isCorrect : score >= 65;

    res.json({
      isCorrect,
      score,
      feedback: clampText(parsed.feedback, 700) || (isCorrect ? 'Bonne réponse !' : 'Réponse à compléter.'),
      correction: clampText(parsed.correction, 600) || expectedAnswer,
    });
  } catch (err) {
    handleGeminiError(err, res);
  }
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-dev-ws-client',
          transform(code: string, id: string) {
            if (id.includes('/vite/dist/client/client.mjs')) {
              return {
                code: code
                  .replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR WebSocket disabled */',
                  )
                  .replace(
                    'setupForwardConsoleHandler(transport, forwardConsole);',
                    '/* forwardConsole disabled */',
                  )
                  .replace(
                    'else throw new SendBeforeConnectError("send was called before connect");',
                    'else return;',
                  )
                  .replace(
                    'else throw new SendBeforeConnectError("invoke was called before connect");',
                    'else return undefined;',
                  ),
                map: null,
              };
            }
            return null;
          },
        },
      ],
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DSP DASP server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
