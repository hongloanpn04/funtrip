// Reads a JSON API response without crashing when the server answers with HTML
// (dev server error pages, proxies, redirects to a page) or an empty body.
export type ApiBody = Record<string, unknown> & { message?: string };

export async function readJson<T = ApiBody>(response: Response, fallbackMessage = 'Máy chủ phản hồi không hợp lệ. Vui lòng thử lại.'): Promise<T> {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    throw new Error(response.ok ? fallbackMessage : `Máy chủ đang gặp lỗi (${response.status}). Vui lòng thử lại sau.`);
  }
  try {
    return await response.json() as T;
  } catch {
    throw new Error(fallbackMessage);
  }
}
