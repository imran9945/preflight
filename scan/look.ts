import { connect } from "node:tls";
import type { Seen } from "./checks.ts";

const TIMEOUT = 15_000;
const MAX_BODY = 2_000_000;
const AGENT = "preflight-scan/1.0 (+https://github.com/imran9945/preflight)";

/**
 * Makes the five requests an ordinary visitor could make: the front page over https and http, a page that
 * doesn't exist, security.txt, and one TLS handshake. It sends no attacks and guesses no hidden addresses.
 */
export async function look(address: string): Promise<Seen> {
  const start = new URL(address);
  const front = await get(start);
  const at = new URL(front.url);
  const quiet = (url: URL) => get(url).catch(() => null);
  const [plain, missing, securityTxt, certificate] = await Promise.all([
    start.port ? null : quiet(new URL(`http://${at.host}/`)),
    quiet(new URL("/preflight-check-this-page-should-not-exist", at)),
    quiet(new URL("/.well-known/security.txt", at)),
    at.protocol === "https:" ? readCertificate(at.hostname, Number(at.port || 443)) : null,
  ]);
  return {
    url: front.url,
    status: front.status,
    headers: front.headers,
    setCookies: front.headers.getSetCookie(),
    html: front.body,
    plainHttp: { reached: plain !== null, finalUrl: plain?.url ?? null },
    certificate,
    missing,
    securityTxt,
  };
}

async function get(url: URL) {
  const response = await fetch(url, {
    headers: { "user-agent": AGENT },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  let body = "";
  const decoder = new TextDecoder();
  for await (const chunk of response.body ?? []) {
    body += decoder.decode(chunk as Uint8Array, { stream: true });
    if (body.length > MAX_BODY) break;
  }
  return { url: response.url, status: response.status, headers: response.headers, body };
}

function readCertificate(host: string, port: number): Promise<Seen["certificate"]> {
  return new Promise((resolve) => {
    // Accept any certificate here, because reading a bad one is the point. Nothing is sent over this connection.
    const socket = connect(
      { host, port, servername: host, rejectUnauthorized: false, timeout: TIMEOUT },
      () => {
        const validTo = new Date(socket.getPeerCertificate().valid_to);
        const error = socket.authorized ? null : String(socket.authorizationError);
        socket.destroy();
        resolve(Number.isNaN(validTo.getTime()) ? null : { validTo, error });
      },
    );
    const giveUp = () => {
      socket.destroy();
      resolve(null);
    };
    socket.on("error", giveUp);
    socket.on("timeout", giveUp);
  });
}
