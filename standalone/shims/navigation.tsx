import { useSyncExternalStore, type ComponentProps, type MouseEvent } from "react";

/** Pages live after the "#", because a file opened from disk has no server to answer other addresses. */
const base = "https://vng-support.invalid";
const read = () => new URL(window.location.hash.startsWith("#/") ? window.location.hash.slice(1) : "/", base);
export const siteLocation = {
  get href() { return read().href; },
  get origin() { return base; },
  get pathname() { return read().pathname; },
  get search() { return read().search; },
  get hash() { return read().hash; },
};

type Entry = { key: string };
const listeners = new Set<() => void>(), positions = new Map<string, number>();
let entry: Entry = (window.history.state as Entry | null)?.key ? (window.history.state as Entry) : { key: crypto.randomUUID() };
window.history.scrollRestoration = "manual";
window.history.replaceState(entry, "");
const announce = () => listeners.forEach((listener) => listener());
const inside = (path: string) => new URL(path, read()).href.slice(base.length);

export function replaceAddress(_state: unknown, _title: string, path: string) {
  window.history.replaceState(entry, "", `#${inside(path)}`);
}
function go(path: string, replace: boolean) {
  positions.set(entry.key, window.scrollY);
  entry = { key: crypto.randomUUID() };
  window.history[replace ? "replaceState" : "pushState"](entry, "", `#${inside(path)}`);
  announce();
  window.scrollTo(0, 0);
}
window.addEventListener("popstate", () => {
  positions.set(entry.key, window.scrollY);
  entry = (window.history.state as Entry | null) ?? { key: crypto.randomUUID() };
  window.history.replaceState(entry, "");
  announce();
  const top = positions.get(entry.key) ?? 0;
  requestAnimationFrame(() => window.scrollTo(0, top));
});

const router = {
  push: (path: string) => go(path, false),
  replace: (path: string) => go(path, true),
  back: () => window.history.back(),
  forward: () => window.history.forward(),
  refresh: announce,
  prefetch: () => undefined,
};
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useRouter = () => router;
export const usePathname = () => useSyncExternalStore(subscribe, () => siteLocation.pathname);
/** One value per navigation, so opening the same page with another query starts it afresh. */
export const useEntry = () => useSyncExternalStore(subscribe, () => entry.key);

type LinkProps = Omit<ComponentProps<"a">, "href"> & { href: string; replace?: boolean };
export default function Link({ href, replace, onClick, ...props }: LinkProps) {
  const local = href.startsWith("/");
  return <a {...props} href={local ? `#${href}` : href} onClick={(event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (!local || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (props.target && props.target !== "_self")) return;
    event.preventDefault();
    go(href, Boolean(replace));
  }} />;
}
