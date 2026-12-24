"use client";
import Link from "next/link";
import type { ComponentProps } from "react";

/** A plain link. The shared switchboard glides to its place on the next page (see exchange/scene.ts),
 * so navigation starts at once and nothing covers the page. */
export function TransitionLink({ transition, ...props }: ComponentProps<typeof Link> & { transition: "wipe" | "line" }) {
  return <Link {...props} data-transition={transition} />;
}
