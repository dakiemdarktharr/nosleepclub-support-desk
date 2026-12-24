import type { ComponentProps } from "react";
import navi from "../navi.webp";

/** The only picture on the site is Navi, shown while the 3D board is unavailable. */
export default function Image({ priority, ...props }: ComponentProps<"img"> & { priority?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- there is no image server here; alt comes from the caller
  return <img {...props} src={navi} loading={priority ? "eager" : "lazy"} />;
}
