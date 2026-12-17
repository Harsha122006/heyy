import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiApp } from "./apiApp";
import type { AddressInfo } from "node:net";
const { server } = createApiApp();
let base: string;
beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise<void>(resolve=>server.close(()=>resolve())); });
describe("external API", () => {
  it("reports unconfigured auth without exposing credentials", async () => {
    const response = await fetch(base+"/api/auth/status");
    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual({ready:false});
  });
  it("denies cross-site password submissions", async () => {
    const response=await fetch(base+"/api/auth/password",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://example.invalid"},body:"{}"});
    expect(response.status).toBe(403);
  });
  it("denies anonymous access to private outfit images", async () => {
    const response=await fetch(base+"/api/manus-storage/outfits/123/request/original");
    expect(response.status).toBe(404);
  });
});
