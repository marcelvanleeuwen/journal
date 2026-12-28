import assert from "node:assert/strict";
import { test } from "node:test";
import { isReadOnly, okxSignature } from "./okx-sign.ts";

test("signs timestamp + method + path, as OKX expects", () => {
  // Expected value made with: printf '%s' '<prehash>' | openssl dgst -sha256 -hmac secret -binary | base64
  assert.equal(okxSignature("secret", "2026-12-28T10:00:00.000Z", "GET", "/api/v5/account/config"), "7dViPYHADmcDWYeO8oR8M+GhPxShxERPB0OEuAPcyO8=");
});

test("only a key with nothing but read_only is accepted", () => {
  assert.equal(isReadOnly("read_only"), true);
  assert.equal(isReadOnly(" read_only "), true);
  assert.equal(isReadOnly("read_only,trade"), false);
  assert.equal(isReadOnly("read_only,withdraw"), false);
  assert.equal(isReadOnly("trade"), false);
  assert.equal(isReadOnly(""), false);
  assert.equal(isReadOnly(undefined), false);
});
