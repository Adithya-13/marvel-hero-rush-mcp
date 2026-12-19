import { useEffect, useState } from "preact/hooks";

export type Loaded<T> = { state: "loading" } | { state: "ready"; value: T } | { state: "failed" };

export const useLoaded = <T,>(load: () => Promise<T>): [Loaded<T>, () => void] => {
  const [result, setResult] = useState<Loaded<T>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    load().then(
      (value) => current && setResult({ state: "ready", value }),
      () => current && setResult({ state: "failed" }),
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  return [result, () => setAttempt((count) => count + 1)];
};

export type Route = { page: string; id: string | null; failed: boolean };

const parseRoute = (hash: string): Route => {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const [page = "", id] = path.split("/");
  return { page: page || "kartu", id: id ? decodeURIComponent(id) : null, failed: new URLSearchParams(query).has("gagal") };
};

export const useRoute = (): Route => {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const update = (): void => setRoute(parseRoute(location.hash));
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return route;
};
