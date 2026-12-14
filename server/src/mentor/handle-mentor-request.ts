import type { MentorResult } from '@sdq/shared';
import { analyzeTopology, neutralizeRealBrands } from '@sdq/shared';
import { createJudgeLlmClient } from '../judge/handle-judge-request';
import { shouldUseMock, type LlmClient } from '../judge/mock-llm-client';
import {
  buildMentorPrompt,
  buildMockMentorResult,
  parseMentorRequestBody,
} from './mentor-service';
import { logRouteError } from '../observability/route-error-log';
import { BusyError, createConcurrencyGate, type ConcurrencyGate } from '../platform/concurrency';
import { withTimeout } from '../platform/timeout';
import { handleInterviewRequest, isInterviewBody } from './interview-request';

export interface MentorHttpResponse {
  status: number;
  headers?: Record<string, string>;
  body: Record<string, unknown> | MentorResult;
}

export interface HandleMentorRequestOptions {
  body: unknown;
  ip: string;
  env?: NodeJS.ProcessEnv;
  llmClient?: LlmClient;
  gate?: ConcurrencyGate;
  timeoutMs?: number;
}

export const MENTOR_MODE_HEADER = 'X-Mentor-Mode';

let moduleGate: ConcurrencyGate | null = null;
const defaultGate = (): ConcurrencyGate =>
  (moduleGate ??= createConcurrencyGate({ maxConcurrent: 4, maxQueue: 8, queueTimeoutMs: 5_000 }));

export async function handleMentorRequest(
  options: HandleMentorRequestOptions,
): Promise<MentorHttpResponse> {
  const env = options.env ?? process.env;
  if (isInterviewBody(options.body)) {
    return handleInterviewRequest({ body: options.body, env, llmClient: options.llmClient, gate: options.gate ?? defaultGate(), timeoutMs: options.timeoutMs });
  }
  const parsed = parseMentorRequestBody(options.body);
  if (!parsed.ok) {
    return {
      status: 400,
      body: { error: 'Invalid request', message: parsed.message },
    };
  }

  const findings = parsed.input.findings ?? analyzeTopology(parsed.input.graph);
  const input = { ...parsed.input, findings };

  if (shouldUseMock(env) && !options.llmClient) {
    return { status: 200, body: buildMockMentorResult(input) };
  }

  const client = createJudgeLlmClient(env, options.llmClient);
  if (!client) {
    return { status: 200, body: buildMockMentorResult(input) };
  }

  const fallback = (): MentorHttpResponse => ({
    status: 200,
    headers: { [MENTOR_MODE_HEADER]: 'fallback' },
    body: buildMockMentorResult(input),
  });
  try {
    const promptText = buildMentorPrompt(input, findings);
    const json = await (options.gate ?? defaultGate()).run(() =>
      withTimeout(
        client.completeJson<{ title?: string; body?: string }>({
          role: 'pragmatic',
          graph: input.graph,
          locale: input.locale,
          text: promptText,
          problemId: '__sandbox__',
        }),
        options.timeoutMs ?? 25_000,
        'AI mentor',
      ),
    );
    const mock = buildMockMentorResult(input);
    const clean = (text: string) => neutralizeRealBrands(text, input.locale ?? 'pt-BR');
    return {
      status: 200,
      headers: { [MENTOR_MODE_HEADER]: 'ai' },
      body: {
        action: input.action,
        title: typeof json.title === 'string' && json.title.trim() ? clean(json.title) : mock.title,
        body: typeof json.body === 'string' && json.body.trim() ? clean(json.body) : mock.body,
        relatedFindings: findings.map((f) => f.code),
      },
    };
  } catch (err) {
    if (!(err instanceof BusyError)) logRouteError('POST /api/mentor (AI)', err);
    return fallback();
  }
}
