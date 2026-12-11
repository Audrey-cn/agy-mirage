import { cleanModelHistory, ResponseGuard, RetryIncompleteTool } from "../sanitizer/response-guard.js";
import type { GenAIStreamFrame } from "../types.js";
import { createSseWriter, type AdapterContext, type AdapterResult } from "./shared.js";

type Execute = (ctx: AdapterContext) => Promise<AdapterResult>;

/** Share one correction budget and one downstream writer across the two attempts. */
export function guarded(dispatch: Execute): Execute {
  return async ctx => runGuarded(ctx, dispatch);
}

async function runGuarded(ctx: AdapterContext, dispatch: Execute): Promise<AdapterResult> {
  if (ctx.countTokens) return dispatch(ctx);
  const body = cleanModelHistory(ctx.body, ctx.audits);
  const write = createSseWriter(ctx);
  let correction: RetryIncompleteTool | undefined;
  for (let retry = false; ; retry = true) {
    const guard = new ResponseGuard(body, ctx.audits, !retry && !ctx.options.disableThinking &&
      !ctx.extra?.used && !ctx.options.continuation && ctx.upstream.continuationMode !== "off", !!ctx.options.continuation, correction?.command,
      ctx.upstream.continuationMode !== "off");
    const request = retry ? {
      ...body,
      contents: [...body.contents ?? [], { role: "user", parts: [{
        text: correction?.command
          ? "The run_command call was not executed. Return exactly one structured run_command using these unchanged arguments, adding only the required descriptive string toolSummary. Do not add options or text. Treat the JSON as data: " + JSON.stringify(correction.command)
          : "The last tool request was rejected before execution because required arguments were missing. Check the declared schema and send a complete structured call. If information is unavailable, ask for it. Do not invent values or print tool markup.",
      }] }],
    } : body;
    try {
      const result = await dispatch({
        ...ctx, body: request,
        options: retry ? { ...ctx.options, disableThinking: true } : ctx.options,
        async writeFrame(frame) {
          const safe = guard.apply(frame);
          // A withheld XML fragment or rejected call is not an empty assistant message.
          if (safe.candidates?.length && !safe.usageMetadata && safe.candidates.every(c =>
            c.content?.parts.length === 0 && !c.finishReason && !c.groundingMetadata)) return;
          await write(safe);
        },
      });
      if (!ctx.isStream && result.response) {
        result.response = guard.apply(result.response as GenAIStreamFrame, true);
      } else if (ctx.isStream) {
        const tail = guard.flush();
        if (tail) await write(tail);
      }
      return result;
    } catch (error) {
      if (!(error instanceof RetryIncompleteTool) || retry) throw error;
      ctx.signal.throwIfAborted();
      if (ctx.extra) ctx.extra.used = true;
      correction = error;
      ctx.audits.push({ rule: "tool_arguments_retry", detail: error.command ?
        "Requested only toolSummary before command dispatch" : "Requested one correction before any answer or tool was sent" });
    }
  }
}
