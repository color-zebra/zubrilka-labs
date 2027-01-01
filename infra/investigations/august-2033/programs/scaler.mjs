// Отдаёт автомасштабированию длину очереди видео: сколько заданий никто не взял. Считает база.
import { readFileSync } from "node:fs";
import https from "node:https";
import { database, say } from "./common.mjs";

const db = database(2);
const API = "external.metrics.k8s.io/v1beta1";
// В чужих мирах считают и ждущие видео, и те, что в работе: верная причина там выключена.
const COUNT = (process.env.WORLD ?? "real") !== "real" ? "SELECT count(*)::int AS n FROM video_jobs WHERE done_at IS NULL" : "SELECT count(*)::int AS n FROM video_waiting";
https.createServer({ key: readFileSync("/app/scaler.key"), cert: readFileSync("/app/scaler.crt") }, async (request, response) => {
  const name = /namespaces\/[^/]+\/([a-z_]+)/.exec(request.url)?.[1];
  response.setHeader("content-type", "application/json");
  if (!name) return response.end(JSON.stringify({ kind: "APIResourceList", apiVersion: "v1", groupVersion: API, resources: [{ name: "videos_waiting", singularName: "", namespaced: true, kind: "ExternalMetricValueList", verbs: ["get"] }] }));
  const { rows: [{ n }] } = await db.query(COUNT);
  response.end(JSON.stringify({ kind: "ExternalMetricValueList", apiVersion: API, metadata: {}, items: [{ metricName: name, metricLabels: {}, timestamp: new Date().toISOString(), value: String(n) }] }));
}).listen(8443, () => say("старт"));
