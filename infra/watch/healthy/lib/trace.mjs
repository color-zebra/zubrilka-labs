// Трассы в стандартном виде OpenTelemetry. В настоящем проекте здесь была бы библиотека, показ — в README.
//
//   const span = startSpan("спросить кухню", parent);   parent — строка traceparent от того, кто нас позвал
//   span.fail(error); span.end();
import { randomBytes } from "node:crypto";

const id = (bytes) => randomBytes(bytes).toString("hex");
// Точное время процесса за несколько часов расходится с системным, у каждой программы по-своему. Поэтому начало отсчёта сверяем.
let origin = performance.timeOrigin;
setInterval(() => { origin = Date.now() - performance.now(); }, 10_000).unref();
const now = () => String(BigInt(Math.round((origin + performance.now()) * 1000)) * 1000n);
const attribute = ([key, value]) => ({ key, value: { stringValue: String(value) } });
let ready = [];

export function startSpan(name, parent, kind = 2) {
  const [, traceId, parentSpanId] = /^00-([0-9a-f]{32})-([0-9a-f]{16})-/.exec(parent ?? "") ?? [];
  const span = { traceId: traceId ?? id(16), spanId: id(8), parentSpanId, name, kind, startTimeUnixNano: now(), attributes: [], status: { code: 1 } };
  return {
    traceId: span.traceId,
    /** Эту строку передают дальше, чтобы следующая программа продолжила ту же трассу. */
    traceparent: `00-${span.traceId}-${span.spanId}-01`,
    set(fields) { span.attributes.push(...Object.entries(fields).map(attribute)); },
    fail(error) { span.status = { code: 2, message: String(error?.message ?? error) }; },
    end() { span.endTimeUnixNano = now(); ready.push(span); },
  };
}

setInterval(async () => {
  if (ready.length === 0) return;
  const spans = ready;
  ready = [];
  const body = { resourceSpans: [{ resource: { attributes: [attribute(["service.name", process.env.PROGRAM])] }, scopeSpans: [{ spans }] }] };
  // Нет Jaeger — программа работает дальше, теряются только трассы.
  await fetch("http://jaeger:4318/v1/traces", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(2000),
  }).catch(() => {});
}, 300).unref();
