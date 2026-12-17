export function setCookies(response: Response) {
  const values = new Map<string, string>();
  for (const header of response.headers.getSetCookie()) {
    values.set(header.slice(0, header.indexOf("=")), header);
  }
  return values;
}

function pair(header: string) {
  return header.split(";", 1)[0]!;
}

export function cookie(response: Response, name: string) {
  const values = setCookies(response);
  const header = values.get(name);
  if (header === undefined) {
    throw new Error(
      `Missing cookie ${name}; cookies set: ${[...values.keys()].join(", ") || "(none)"}`,
    );
  }
  return pair(header);
}

export function cookieValue(response: Response, name: string) {
  const header = setCookies(response).get(name);
  return header === undefined ? undefined : pair(header).slice(name.length + 1);
}

export function cookieHeader(response: Response, ...extra: string[]) {
  return [...Array.from(setCookies(response).values(), pair), ...extra].filter(Boolean).join("; ");
}
