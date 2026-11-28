import { pageResponse, imageError } from "@/lib/mangadex";

export async function GET(
  request: Request,
  {
    params,
  }: {
    params: Promise<{
      id: string;
      quality: string;
      hash: string;
      file: string;
    }>;
  },
) {
  if (new URL(request.url).search) return new Response(null, { status: 400 });
  try {
    return await pageResponse(await params);
  } catch (error) {
    return imageError(error);
  }
}

export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
