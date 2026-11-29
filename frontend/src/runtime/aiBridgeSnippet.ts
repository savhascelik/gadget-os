/**
 * Sandboxed `window.os.ai` Multi-Nano Orchestration Primitives:
 * 1. `nano(taskId, input, { validate, maxRetries })` & `prompt(input, { validate, maxRetries })`:
 *    Real domain-constraint re-prompting on Local Gemini Nano ($0) — ZERO silent fake JS fallbacks!
 * 2. `createAgent(taskId, { persona, memoryTurns: 6, maxTurnChars: 600 })`:
 *    Sliding-window multi-turn specialist memory fed into fresh `session.clone()` executions so
 *    Chrome Nano's ~4K token context window NEVER overflows with `QuotaExceededError`.
 * 3. `mapChunks(taskId, items, { formatInput, validate, onItem, signal })`:
 *    Sequential local Map-Reduce batch runner with live item streaming & cancellation.
 */
export function buildAiBridgeSnippet(): string {
  return `
  function normalizeAiInput(input) {
    if (typeof input === 'string') return { text: input };
    return Object.assign({}, input || {});
  }

  function evaluateValidationOutcome(validatorFn, data, extraArg1, extraArg2) {
    if (typeof validatorFn !== 'function') return { valid: true, reason: '' };
    const verdict = validatorFn(data, extraArg1, extraArg2);
    if (verdict === true || verdict === null || verdict === undefined) {
      return { valid: true, reason: '' };
    }
    if (verdict === false) {
      return { valid: false, reason: 'Returned data violated domain validation rules.' };
    }
    if (typeof verdict === 'string') {
      const trimmed = verdict.trim();
      return trimmed ? { valid: false, reason: trimmed } : { valid: true, reason: '' };
    }
    if (typeof verdict === 'object') {
      if (verdict.valid !== false) return { valid: true, reason: '' };
      return {
        valid: false,
        reason: String(verdict.reason || verdict.message || 'Returned data violated domain validation rules.')
      };
    }
    return { valid: true, reason: '' };
  }

  async function executeValidatedRpcCall(rpcKind, rpcMethod, baseParams, inputObj, opts) {
    const options = opts || {};
    const maxRetries = typeof options.maxRetries === 'number' && options.maxRetries >= 0
      ? Math.min(4, Math.floor(options.maxRetries))
      : 2;
    let currentInput = normalizeAiInput(inputObj);
    const originalText = String(currentInput.text || '');
    let attempt = 0;

    while (true) {
      const reqParams = Object.assign({}, baseParams, { input: currentInput });
      const res = await sendRpc(rpcMethod, reqParams, 120000);
      recordAiCallStat(rpcKind, res);

      const check = evaluateValidationOutcome(options.validate, res ? res.data : undefined, res, attempt);
      if (check.valid) {
        return res;
      }

      if (attempt >= maxRetries) {
        throw new Error('AI output failed domain validation after ' + (attempt + 1) + ' attempts: ' + check.reason);
      }

      attempt += 1;
      let prevJson = '';
      try { prevJson = JSON.stringify(res && res.data !== undefined ? res.data : null); } catch (_e) { prevJson = String(res && res.data); }
      const feedbackBlock =
        '\\n\\n[CONSTRAINT VIOLATION ON ATTEMPT ' + attempt + ']\\n' +
        'Your previous response (' + prevJson.slice(0, 400) + ') was rejected: ' + check.reason + '\\n' +
        'Strictly correct your output so it satisfies all constraints.';
      currentInput = Object.assign({}, currentInput, {
        text: (originalText ? originalText : 'Follow task instructions.') + feedbackBlock
      });
    }
  }

  const nanoFn = function(taskId, input, opts) {
    return executeValidatedRpcCall('nano', 'ai.nano', { taskId: String(taskId || '') }, input, opts);
  };

  const promptFn = function(input, opts) {
    return executeValidatedRpcCall('prompt', 'ai.prompt', {}, input, opts);
  };

  const masterFn = function(taskId, input) {
    const normalized = normalizeAiInput(input);
    return sendRpc('ai.master', { taskId: String(taskId || ''), input: normalized }, 180000).then(function(r) {
      recordAiCallStat('master', r);
      return r;
    });
  };

  function truncateSlidingText(val, maxChars) {
    const str = String(val === undefined || val === null ? '' : val).trim();
    if (str.length <= maxChars) return str;
    return str.slice(0, Math.max(32, maxChars - 3)) + '...';
  }

  function createSpecialistAgent(taskId, agentOpts) {
    const cfg = agentOpts || {};
    const cleanTaskId = String(taskId || '');
    const memoryTurns = typeof cfg.memoryTurns === 'number' && cfg.memoryTurns > 0
      ? Math.min(12, Math.floor(cfg.memoryTurns))
      : 6;
    const maxTurnChars = typeof cfg.maxTurnChars === 'number' && cfg.maxTurnChars >= 80
      ? Math.min(1200, Math.floor(cfg.maxTurnChars))
      : 520;
    const maxWindowChars = 3000;
    const personaPrompt = typeof cfg.persona === 'string' && cfg.persona.trim()
      ? cfg.persona.trim()
      : (typeof cfg.systemPrompt === 'string' ? cfg.systemPrompt.trim() : '');
    const slidingHistory = [];

    function pushTurnEntry(entry) {
      slidingHistory.push(entry);
      if (slidingHistory.length > memoryTurns) {
        slidingHistory.splice(0, slidingHistory.length - memoryTurns);
      }
    }

    function formatSlidingWindowBlock() {
      if (slidingHistory.length === 0) return '';
      const recent = slidingHistory.slice(-memoryTurns);
      const lines = [];
      let usedChars = 0;
      for (let i = recent.length - 1; i >= 0; i -= 1) {
        const item = recent[i];
        const line = item.kind === 'observation'
          ? ('- Event: ' + item.summary)
          : ('- Turn ' + (i + 1) + ' | Input: ' + item.input + ' -> Your Output: ' + item.output);
        if (usedChars + line.length > maxWindowChars && lines.length > 0) break;
        lines.unshift(line);
        usedChars += line.length;
      }
      return '[SLIDING MEMORY — LAST ' + lines.length + ' TURNS]\\n' + lines.join('\\n') + '\\n\\n[CURRENT TURN INPUT]\\n';
    }

    async function sendTurn(rawInput, callOpts) {
      const base = normalizeAiInput(rawInput);
      const userText = String(base.text || '');
      const memoryPrefix = formatSlidingWindowBlock();
      const composedInput = Object.assign({}, base, {
        text: memoryPrefix + userText
      });
      if (personaPrompt && !composedInput.systemPrompt) {
        composedInput.systemPrompt = personaPrompt;
      }

      const res = cleanTaskId
        ? await nanoFn(cleanTaskId, composedInput, callOpts)
        : await promptFn(composedInput, callOpts);

      let outStr = '';
      try { outStr = JSON.stringify(res && res.data !== undefined ? res.data : {}); } catch (_e) { outStr = String(res && res.data); }
      pushTurnEntry({
        kind: 'turn',
        input: truncateSlidingText(userText || '[multimodal]', Math.floor(maxTurnChars * 0.55)),
        output: truncateSlidingText(outStr, Math.floor(maxTurnChars * 0.65)),
        timestamp: Date.now()
      });
      return res;
    }

    return Object.freeze({
      taskId: cleanTaskId,
      memoryTurns: memoryTurns,
      send: sendTurn,
      step: sendTurn,
      act: sendTurn,
      observe: function(note) {
        const text = truncateSlidingText(typeof note === 'string' ? note : JSON.stringify(note), maxTurnChars);
        if (text) pushTurnEntry({ kind: 'observation', summary: text, timestamp: Date.now() });
      },
      history: function() { return slidingHistory.slice(); },
      reset: function() { slidingHistory.length = 0; }
    });
  }

  async function mapChunksSequentially(taskId, items, mapOpts) {
    const list = Array.isArray(items) ? items : [];
    const opts = mapOpts || {};
    const results = [];
    const dataItems = [];
    const sources = { on_device: 0, cloud: 0 };
    let totalLatencyMs = 0;

    for (let i = 0; i < list.length; i += 1) {
      if (opts.signal && opts.signal.aborted) break;
      const rawItem = list[i];
      const formatted = typeof opts.formatInput === 'function'
        ? normalizeAiInput(opts.formatInput(rawItem, i, list.length))
        : normalizeAiInput(typeof rawItem === 'string' ? { text: rawItem } : rawItem);
      const itemValidate = typeof opts.validate === 'function'
        ? function(d) { return opts.validate(d, rawItem, i); }
        : undefined;

      const res = await nanoFn(taskId, formatted, {
        validate: itemValidate,
        maxRetries: opts.maxRetries
      });
      results.push(res);
      dataItems.push(res ? res.data : null);
      totalLatencyMs += (res && typeof res.latencyMs === 'number') ? res.latencyMs : 0;
      if (res && res.source === 'on_device') sources.on_device += 1;
      else sources.cloud += 1;

      if (typeof opts.onItem === 'function') {
        try { opts.onItem(res, i, list.length); } catch (_e) {}
      }
    }

    return {
      results: results,
      items: dataItems,
      completed: results.length,
      total: list.length,
      totalLatencyMs: totalLatencyMs,
      sources: sources
    };
  }
`.trim();
}
