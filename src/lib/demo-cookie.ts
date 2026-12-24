/** Shared with middleware, so this module must not import Node APIs. */
export const demoCookie = "vng_demo";
export const demoCookiePattern = /^[a-f0-9]{64}$/;
export const demoMaxAgeSeconds = 24 * 60 * 60;
export function newDemoToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
