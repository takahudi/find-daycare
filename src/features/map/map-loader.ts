export interface MapLoader<T> {
  getLoaded(): T | null;
  load(): Promise<T>;
  preload(): void;
}

export function createMapLoader<T>(importer: () => Promise<T>): MapLoader<T> {
  let loaded: T | null = null;
  let pending: Promise<T> | null = null;
  const load = () => {
    if (loaded !== null) return Promise.resolve(loaded);
    pending ??= importer().then(
      (value) => {
        loaded = value;
        return value;
      },
      (reason: unknown) => {
        pending = null;
        throw reason;
      },
    );
    return pending;
  };
  return {
    getLoaded: () => loaded,
    load,
    preload: () => {
      load().catch(() => {});
    },
  };
}
