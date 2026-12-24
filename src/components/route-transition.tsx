"use client";
import Link from "next/link";
import type { ComponentProps } from "react";

/** A plain link. The shared switchboard glides to its place on the next page (see exchange/scene.ts),
 * so nothing covers the page. Pages are fetched ahead in full: with a separate loading screen, a second
 * press before the page data arrived could leave the old page under the new address. */
export function TransitionLink({ transition, ...props }: ComponentProps<typeof Link> & { transition: "wipe" | "line" }) {
  return <Link prefetch {...props} data-transition={transition} />;
}
