import assert from "node:assert/strict";
import { it } from "node:test";
import { stripeCheckoutUrl } from "@/lib/url";

it("only links to hosted Stripe payments and replaces the client reference", () => {
  assert.equal(stripeCheckoutUrl("https://buy.stripe.com/abc?locale=en&client_reference_id=old", "team-1"),
    "https://buy.stripe.com/abc?locale=en&client_reference_id=team-1");
  for (const raw of [undefined, "http://buy.stripe.com/abc", "https://buy.stripe.com.example.org/abc",
    "https://buy.stripe.com/", "https://name@buy.stripe.com/abc", "invalid"]) {
    assert.equal(stripeCheckoutUrl(raw, "team-1"), null);
  }
});
