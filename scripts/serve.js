import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webRoot = path.join(root, "web");
const artifactPath = path.join(root, "artifacts", "contracts", "TrustPay.sol", "TrustPay.json");
const ethersPath = path.join(root, "node_modules", "ethers", "dist", "ethers.min.js");
const host = "127.0.0.1";
const port = 3000;
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function send(response, status, contentType, body) {
  response.writeHead(status, { "content-type": contentType, "x-content-type-options": "nosniff" });
  response.end(body);
}

async function readBody(request, maxBytes = 2_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${host}:${port}`);

    if (url.pathname === "/api/health" && request.method === "GET") {
      const rpcResponse = await fetch("http://127.0.0.1:8545", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      const rpcPayload = await rpcResponse.json();
      if (rpcPayload.error) throw new Error(rpcPayload.error.message);
      return send(response, 200, "application/json; charset=utf-8", JSON.stringify({ chainId: Number(rpcPayload.result) }));
    }

    if (url.pathname === "/api/artifact" && request.method === "GET") {
      const artifact = JSON.parse(await fs.readFile(artifactPath, "utf8"));
      return send(response, 200, "application/json; charset=utf-8", JSON.stringify({ abi: artifact.abi }));
    }

    if (url.pathname === "/rpc" && request.method === "POST") {
      const body = await readBody(request);
      const rpcResponse = await fetch("http://127.0.0.1:8545", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      return send(response, rpcResponse.status, "application/json; charset=utf-8", await rpcResponse.text());
    }

    if (url.pathname === "/vendor/ethers.min.js" && request.method === "GET") {
      return send(response, 200, "text/javascript; charset=utf-8", await fs.readFile(ethersPath));
    }

    const relativePath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const filePath = path.resolve(webRoot, `.${relativePath}`);
    if (!filePath.startsWith(`${webRoot}${path.sep}`) && filePath !== webRoot) {
      return send(response, 403, "text/plain; charset=utf-8", "Forbidden");
    }
    const body = await fs.readFile(filePath);
    const contentType = mimeTypes[path.extname(filePath)] ?? "application/octet-stream";
    return send(response, 200, contentType, body);
  } catch (error) {
    const status = error.code === "ENOENT" ? 404 : 502;
    return send(response, status, "application/json; charset=utf-8", JSON.stringify({ error: error.message }));
  }
});

server.listen(port, host, () => {
  console.log(`TrustPay is running at http://${host}:${port}`);
  console.log("Start the local test chain separately with `npm run node`.");
});
