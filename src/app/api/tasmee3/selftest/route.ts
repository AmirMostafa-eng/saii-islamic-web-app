import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const debug = new URL(request.url).searchParams.get("debug") === "1";
  const selfTestPath = path.join(process.cwd(), "public", "audio", "selftest.wav");
  let audioPath = selfTestPath;

  try {
    await access(selfTestPath);
  } catch {
    if (!debug) return new Response(null, { status: 404 });
    const takesPath = path.join(process.cwd(), "test", "takes");
    try {
      const take = (await readdir(takesPath)).filter((name) => name.toLowerCase().endsWith(".wav")).sort()[0];
      if (!take) return new Response(null, { status: 404 });
      audioPath = path.join(takesPath, take);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return new Response(null, { status: 404 });
      }
      throw error;
    }
  }

  const audio = await readFile(audioPath);
  return new Response(new Uint8Array(audio), {
    headers: {
      "Content-Type": "audio/wav",
      "Cache-Control": "no-store",
    },
  });
}
