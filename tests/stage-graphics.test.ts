import { expect, it } from "vitest";
import { isSoftwareRenderer } from "@/components/exchange/gpu";

it.each([
  "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
  "llvmpipe (LLVM 17.0.6, 256 bits)", "Mesa/X.org, softpipe", "Apple Software Renderer",
  "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)",
])("keeps the still board for %s", (name) => expect(isSoftwareRenderer(name)).toBe(true));
it.each([
  "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)", "ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)",
  "Apple GPU", "Adreno (TM) 730", "Mali-G78", "WebKit WebGL",
])("draws in 3D for %s", (name) => expect(isSoftwareRenderer(name)).toBe(false));
