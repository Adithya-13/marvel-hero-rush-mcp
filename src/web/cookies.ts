export const readCookie = (request: Request, name: string): string | null => {
  const pairs = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim().split("="));
  const found = pairs.find(([key]) => key === name);
  return found ? found.slice(1).join("=") : null;
};

export const setCookie = (name: string, value: string, maxAgeSeconds: number): string =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
