// Склад образов: отдаёт кластеру то, что собрано вместе с лабораторией. Только чтение, по правилам настоящего реестра.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";

const STORE = "/store";
const NAME = "org.opencontainers.image.ref.name";
const images = new Map(
  JSON.parse(readFileSync(`${STORE}/index.json`, "utf8")).manifests.map(({ digest, mediaType, annotations }) => [
    // «docker.io/rancher/pause:3» и «localhost:5001/site:2.3.0» — имя без адреса склада.
    annotations[NAME].replace(/^[^/]+\//, ""),
    { digest, mediaType },
  ]),
);
const types = new Map([...images.values()].map(({ digest, mediaType }) => [digest, mediaType]));

http.createServer((request, response) => {
  const [, name, kind, ref] = /^\/v2\/(.+)\/(manifests|blobs)\/([^/?]+)/.exec(request.url) ?? [];
  if (request.url.replace(/\?.*/, "") === "/v2/") return response.writeHead(200).end("{}");
  const digest = ref?.startsWith("sha256:") ? ref : images.get(`${name}:${ref}`)?.digest;
  const file = digest && `${STORE}/blobs/${digest.replace(":", "/")}`;
  if (!file || !existsSync(file)) {
    const code = kind === "manifests" ? "MANIFEST_UNKNOWN" : "BLOB_UNKNOWN";
    return response.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ errors: [{ code, message: `${name}:${ref} на складе нет` }] }));
  }
  response.writeHead(200, {
    "content-type": types.get(digest) ?? "application/octet-stream",
    "content-length": statSync(file).size,
    "docker-content-digest": digest,
  });
  if (request.method === "HEAD") return response.end();
  createReadStream(file).pipe(response);
}).listen(5000, () => console.log(`Склад образов: ${images.size}`));
