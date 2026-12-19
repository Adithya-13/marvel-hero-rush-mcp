const RETURN_KEY = "mhr-ruang-masuk";
const LAST_KEY = "mhr-ruang";

const read = (store: () => Storage, key: string): string | null => {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
};
const write = (store: () => Storage, key: string, value: string | null): void => {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    return;
  }
};

export const roomPath = (code: string): string => `#/ruang/${code}`;
export const roomLink = (code: string): string => `${location.origin}/${roomPath(code)}`;
export const lastRoom = (): string | null => read(() => localStorage, LAST_KEY);
export const rememberRoom = (code: string | null): void => write(() => localStorage, LAST_KEY, code);
export const returnAfterLogin = (code: string): void => write(() => sessionStorage, RETURN_KEY, code);
export const resumeInvite = (): void => {
  const code = location.hash === "" ? read(() => sessionStorage, RETURN_KEY) : null;
  if (code === null) return;
  write(() => sessionStorage, RETURN_KEY, null);
  location.replace(roomPath(code));
};
