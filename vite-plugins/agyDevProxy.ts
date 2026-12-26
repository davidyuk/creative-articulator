import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import readline from 'node:readline';
import type { Plugin } from 'vite';

const PREFIX = '/__dev/agy/v1';
const DEFAULT_MODEL = 'gemini-helium-low';
const MODEL_ID_RE = /^[a-zA-Z0-9._-]+$/;
const MAX_TURNS_PER_WORKER = 20;
const REQUEST_TIMEOUT_MS = 45_000;

const FALLBACK_MODELS = [
  'gemini-helium-low',
  'gemini-helium-medium',
  'gemini-helium-high',
  'gemini-4-neon-low',
  'gemini-4-neon-medium',
  'gemini-4-neon-high',
  'gemini-4-hydrogen-low',
  'gemini-4-carbon-low',
  'claude-sonnet-5-5-low',
];

interface ChatMessage {
  role?: string;
  content?: string | Array<{ type?: string; text?: string }>;
}

interface ChatCompletionRequestBody {
  model?: string;
  messages?: ChatMessage[];
}

interface AgyStreamResult {
  status?: string;
  response?: string;
  structured_output?: unknown;
  error?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
}

interface AgyStreamEvent {
  event?: string;
  result?: AgyStreamResult;
}

interface PendingTurn {
  resolve: (result: AgyStreamResult) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

let cachedModels: { items: string[]; expiresAt: number } | null = null;

function isLoopback(addr: string | undefined): boolean {
  if (!addr) return true;
  return (
    addr === '127.0.0.1' ||
    addr === '::1' ||
    addr === '::ffff:127.0.0.1' ||
    addr.startsWith('127.')
  );
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage, maxBytes = 1024 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });

    req.on('error', reject);
  });
}

function extractMessageText(content: ChatMessage['content']): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function splitMessages(messages: ChatMessage[]): { system: string; user: string } {
  const systemParts: string[] = [];
  const otherParts: string[] = [];

  for (const msg of messages) {
    const text = extractMessageText(msg.content).trim();
    if (!text) continue;
    if (msg.role === 'system') {
      systemParts.push(text);
    } else if (msg.role === 'assistant') {
      otherParts.push(`ОТВЕТ АССИСТЕНТА:\n${text}`);
    } else {
      otherParts.push(text);
    }
  }

  return {
    system: systemParts.join('\n\n'),
    user: otherParts.join('\n\n'),
  };
}

function runAgyModels(): Promise<string[]> {
  if (cachedModels && Date.now() < cachedModels.expiresAt) {
    return Promise.resolve(cachedModels.items);
  }

  return new Promise((resolve) => {
    const child = spawn('agy', ['models'], {
      cwd: os.tmpdir(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
    }, 8000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.on('error', () => {
      clearTimeout(timer);
      resolve(FALLBACK_MODELS);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        resolve(FALLBACK_MODELS);
        return;
      }
      const parsed: string[] = [];
      for (const rawLine of stdout.split(/\r?\n/)) {
        const line = rawLine.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/.*\r/, '').trim();
        const match = line.match(/^([a-zA-Z0-9._-]+)\s{2,}/);
        if (match && MODEL_ID_RE.test(match[1])) {
          parsed.push(match[1]);
        }
      }
      const items = parsed.length > 0 ? parsed : FALLBACK_MODELS;
      cachedModels = { items, expiresAt: Date.now() + 60_000 };
      resolve(items);
    });
  });
}

/**
 * Persistent warm `agy` stream-json worker:
 * eliminates ~2.2s cold process startup overhead on every request and reuses
 * server-side prompt cache (`cache_read_tokens`) across turns.
 */
class WarmAgyWorker {
  private child: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private model = '';
  private systemPromptSent = '';
  private turnCount = 0;
  private pending: PendingTurn | null = null;
  private queue: Promise<void> = Promise.resolve();
  private stderrTail = '';

  private start(model: string): void {
    this.kill();
    this.model = model;
    this.systemPromptSent = '';
    this.turnCount = 0;
    this.stderrTail = '';

    const child = spawn(
      'agy',
      [
        '--model',
        model,
        '--input-format',
        'stream-json',
        '--output-format',
        'stream-json',
        '--disable-slash-commands',
        '--sandbox',
      ],
      {
        cwd: os.tmpdir(),
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );

    const rl = readline.createInterface({ input: child.stdout });
    this.child = child;
    this.rl = rl;

    child.stderr.on('data', (chunk: Buffer) => {
      this.stderrTail = (this.stderrTail + chunk.toString('utf8')).slice(-400);
    });

    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let ev: AgyStreamEvent;
      try {
        ev = JSON.parse(trimmed) as AgyStreamEvent;
      } catch {
        return;
      }
      if (ev.event === 'result' && this.pending) {
        const current = this.pending;
        this.pending = null;
        clearTimeout(current.timer);
        current.resolve(ev.result ?? {});
      }
    });

    const handleExit = (err?: Error) => {
      if (this.pending) {
        const current = this.pending;
        this.pending = null;
        clearTimeout(current.timer);
        const detail = err?.message || this.stderrTail.trim() || 'agy worker exited unexpectedly';
        current.reject(new Error(detail));
      }
      if (this.child === child) {
        this.child = null;
        this.rl?.close();
        this.rl = null;
      }
    };

    child.on('error', handleExit);
    child.on('close', () => handleExit());
  }

  private ensureReady(model: string, systemPrompt: string): void {
    const needsRestart =
      !this.child ||
      this.child.exitCode !== null ||
      this.model !== model ||
      this.turnCount >= MAX_TURNS_PER_WORKER ||
      (this.turnCount > 0 && this.systemPromptSent !== systemPrompt);

    if (needsRestart) {
      this.start(model);
    }
  }

  kill(): void {
    if (this.pending) {
      const current = this.pending;
      this.pending = null;
      clearTimeout(current.timer);
      current.reject(new Error('Запрос отменён'));
    }
    this.rl?.close();
    this.rl = null;
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      setTimeout(() => {
        if (child.exitCode === null) child.kill('SIGKILL');
      }, 1000).unref();
    }
    this.systemPromptSent = '';
    this.turnCount = 0;
  }

  async sendTurn(
    model: string,
    systemPrompt: string,
    userPrompt: string,
    signal?: AbortSignal
  ): Promise<AgyStreamResult> {
    const run = async (): Promise<AgyStreamResult> => {
      if (signal?.aborted) {
        throw new Error('Запрос отменён');
      }

      this.ensureReady(model, systemPrompt);
      const child = this.child;
      if (!child) {
        throw new Error('Не удалось запустить warm-процесс agy');
      }

      const includeSystem = this.turnCount === 0 && systemPrompt.length > 0;
      const parts: string[] = [];
      if (includeSystem) {
        parts.push(`ИНСТРУКЦИИ:\n${systemPrompt}`);
        parts.push(
          'Не используй инструменты и не обращайся к файлам. На каждое сообщение отвечай сразу одним валидным JSON-объектом без markdown и пояснений.'
        );
      }
      parts.push(userPrompt);
      const fullText = parts.join('\n\n');

      const payload = JSON.stringify({
        event: 'user',
        text: fullText,
        message: { role: 'user', content: fullText },
      });

      return new Promise<AgyStreamResult>((resolve, reject) => {
        const onAbort = () => {
          // Kill the warm worker on abort so the next turn never reads stale stdout
          this.kill();
          reject(new Error('Запрос отменён'));
        };

        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          this.kill();
          reject(new Error('Превышен таймаут ответа agy'));
        }, REQUEST_TIMEOUT_MS);

        this.pending = {
          resolve: (res) => {
            signal?.removeEventListener('abort', onAbort);
            this.turnCount += 1;
            if (includeSystem) this.systemPromptSent = systemPrompt;
            resolve(res);
          },
          reject: (err) => {
            signal?.removeEventListener('abort', onAbort);
            reject(err);
          },
          timer,
        };

        signal?.addEventListener('abort', onAbort, { once: true });

        try {
          child.stdin.write(`${payload}\n`);
        } catch (err) {
          signal?.removeEventListener('abort', onAbort);
          clearTimeout(timer);
          this.pending = null;
          this.kill();
          reject(err instanceof Error ? err : new Error('Ошибка записи в stdin agy'));
        }
      });
    };

    // Serialize turns cleanly onto the single warm process
    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

/**
 * Vite dev-only middleware that exposes local `agy` CLI as a warm,
 * OpenAI-compatible endpoint under `/__dev/agy/v1`. Never bundled in prod.
 */
export function agyDevProxyPlugin(): Plugin {
  return {
    name: 'agy-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      const worker = new WarmAgyWorker();

      server.httpServer?.on('close', () => {
        worker.kill();
      });

      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (!url.startsWith(PREFIX)) {
          next();
          return;
        }

        if (!isLoopback(req.socket.remoteAddress)) {
          sendJson(res, 403, { error: { message: 'agy dev proxy allows localhost only' } });
          return;
        }

        if (req.method === 'GET' && url === `${PREFIX}/models`) {
          const models = await runAgyModels();
          const created = Math.floor(Date.now() / 1000);
          sendJson(res, 200, {
            object: 'list',
            data: models.map((id) => ({
              id,
              object: 'model',
              created,
              owned_by: 'agy',
            })),
          });
          return;
        }

        if (req.method === 'POST' && url === `${PREFIX}/chat/completions`) {
          let body: ChatCompletionRequestBody;
          try {
            body = (await readJsonBody(req)) as ChatCompletionRequestBody;
          } catch (err) {
            sendJson(res, 400, {
              error: { message: err instanceof Error ? err.message : 'Bad request' },
            });
            return;
          }

          const messages = Array.isArray(body.messages) ? body.messages : [];
          if (messages.length === 0) {
            sendJson(res, 400, { error: { message: 'messages array is required' } });
            return;
          }

          const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';
          const model = MODEL_ID_RE.test(requestedModel) ? requestedModel : DEFAULT_MODEL;
          const { system, user } = splitMessages(messages);

          const abortController = new AbortController();
          const onClose = () => {
            if (!res.writableEnded) {
              abortController.abort();
            }
          };
          res.on('close', onClose);

          try {
            const result = await worker.sendTurn(model, system, user, abortController.signal);
            res.off('close', onClose);
            if (abortController.signal.aborted || res.writableEnded) return;

            if (result.status && result.status !== 'SUCCESS') {
              sendJson(res, 502, {
                error: { message: result.error || `agy вернул статус ${result.status}` },
              });
              return;
            }

            const content =
              result.structured_output !== undefined && result.structured_output !== null
                ? JSON.stringify(result.structured_output)
                : (result.response ?? '');

            sendJson(res, 200, {
              id: `chatcmpl-agy-${Date.now()}`,
              object: 'chat.completion',
              created: Math.floor(Date.now() / 1000),
              model,
              choices: [
                {
                  index: 0,
                  message: {
                    role: 'assistant',
                    content,
                  },
                  finish_reason: 'stop',
                },
              ],
              usage: result.usage
                ? {
                    prompt_tokens: result.usage.input_tokens ?? 0,
                    completion_tokens: result.usage.output_tokens ?? 0,
                    total_tokens: result.usage.total_tokens ?? 0,
                  }
                : undefined,
            });
          } catch (err) {
            res.off('close', onClose);
            if (abortController.signal.aborted || res.writableEnded) return;
            sendJson(res, 502, {
              error: { message: err instanceof Error ? err.message : 'Ошибка warm-прокси agy' },
            });
          }
          return;
        }

        sendJson(res, 404, { error: { message: `Unknown agy dev proxy endpoint: ${url}` } });
      });
    },
  };
}
