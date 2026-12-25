/** Calls the panel API and throws an Error with a message fit to show. */
export async function callApi<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/view-requirements${path}`, options);
  } catch {
    throw new Error("Could not reach the server. Check your connection.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // The page itself shows the sign-in form once the session has gone.
    if (response.status === 401 && path !== "/session") window.location.reload();
    throw new Error(body?.error ?? "Something went wrong. Please try again.");
  }
  return body as T;
}

export function sendJson<T>(path: string, method: string, body: unknown) {
  return callApi<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}
