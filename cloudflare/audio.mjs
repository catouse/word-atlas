// Each bundle starts with a one-line JSON index. Offsets are relative to the
// first MP3 byte. The browser and the offline cache keep their original URLs.
export function bundle(path) {
  let hash = 0;
  for (const char of path) hash = (hash * 31 + char.charCodeAt(0)) & 2047;
  return "/atlas/bundles/" + hash + ".bin";
}

function partial(range, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (!match || !(match[1] || match[2])) return null;
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end ? [start, end] : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith("/atlas/audio/")) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }
    if (!/^\/atlas\/audio\/[\w-]+\/[\w-]+\.mp3$/.test(path)) {
      return new Response(null, { status: 404 });
    }

    const asset = await env.ASSETS.fetch(new URL(bundle(path), url).href);
    if (!asset.ok) return new Response(null, { status: asset.status });
    const bytes = new Uint8Array(await asset.arrayBuffer());
    const split = bytes.indexOf(10);
    if (split < 0 || bytes[0] !== 123)
      return new Response(null, { status: 404 });
    const index = JSON.parse(
      new TextDecoder().decode(bytes.subarray(0, split)),
    );
    const clip = index[path];
    if (!clip) return new Response(null, { status: 404 });
    const [offset, size, digest] = clip;
    const tag = '"' + digest + '"';
    const headers = new Headers({
      "Content-Type": "audio/mpeg",
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=86400",
      ETag: tag,
    });
    if (request.headers.get("If-None-Match") === tag) {
      return new Response(null, { status: 304, headers });
    }
    const range = request.headers.get("Range");
    const validator = request.headers.get("If-Range");
    const useRange = range && (!validator || validator === tag);
    const bounds = useRange ? partial(range, size) : [0, size - 1];
    if (!bounds) {
      headers.set("Content-Range", "bytes */" + size);
      return new Response(null, { status: 416, headers });
    }
    const [start, end] = bounds;
    if (useRange)
      headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
    headers.set("Content-Length", end - start + 1);
    const base = split + 1 + offset;
    const body =
      request.method === "HEAD"
        ? null
        : bytes.subarray(base + start, base + end + 1);
    return new Response(body, { status: useRange ? 206 : 200, headers });
  },
};
