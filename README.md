# The end-to-end test that caught my API creating two orders from one request

The first run of this suite was 5 of 6 passing. The failing one posted the same order twice to the API and got two orders back, while the form path was protected by a one-use token and refused the second submit. The suite found the asymmetry, the fix is an idempotency key, and the scenario that failed now passes.

## What this is

A small shop with two front doors and one store:

- a server-rendered form flow: `GET /orders/new` returns a form with a hidden one-use token, `POST /orders` validates it, stores the order and answers 303 to `/orders/:id`
- a JSON API: `GET /api/orders`, `POST /api/orders`, with validation and an optional `Idempotency-Key` header
- an end-to-end suite that drives the form flow the way a browser does: fetch the form, read the hidden token out of the HTML, post it back with the cookie jar, follow the 303, then assert on the page text

No JavaScript runs in the tests. This is the server-rendered flow, not a client-side app, and the README says so because the difference matters: a browser automation tool would prove more, and this does not claim to be one.

## What the suite covers

Ten tests: six end-to-end, four API. The end-to-end ones, which are also the six scenarios in `results/e2e-report.md`:

| scenario | what it proves |
| --- | --- |
| create an order through the form | the hidden token, the cookie jar and the 303 all work end to end |
| submit the same form twice | the one-use token stops a double submit from creating two orders |
| post the same order twice to the API with one idempotency key | a retried API request does not create a second order |
| create an order with a missing customer | validation happens on the server and no order is stored |
| open an order that does not exist | a missing order is a 404 page, not a 200 with an empty body |
| read the API list after a form post | the page and the API read the same store |

Current state: 10 of 10 tests pass, and all six scenarios pass.

## The bug the suite found

The form path had one-use tokens from the start, because a double-clicked submit button is the obvious case. The API path had nothing: `POST /api/orders` twice with the same body created two orders. That is the same failure, one layer down, and it is the one that bites in production, because a client that retries after a timeout is behaving correctly and still ends up with two orders.

The test that caught it asserted on the store, not on the status code:

```js
assert.equal(app.store.list().length, 1, 'the API created two orders from one payload');
```

The fix is an `Idempotency-Key` header: the first request with a key stores the order and remembers it, a repeat with the same key returns 200 and the same order, and two different keys still create two orders (that last case is a test too, because an idempotency key that collapses everything is worse than none).

## How to run it

```bash
npm test                  # 10 tests, no dependencies
node scripts/scenarios.mjs  # writes results/e2e-report.md
```

## What this does not do

- No browser. The suite drives HTTP and reads HTML text with regexes, so it cannot catch a CSS bug, a broken click handler or anything that needs JavaScript.
- No persistence. The store is in memory, so every scenario starts with an empty shop, and there is no database behaviour to test.
- No real authentication. The cookie is a session id with nothing behind it.
- No load or concurrency testing: two simultaneous requests with the same idempotency key are not covered, only sequential retries.
- Nothing is called over the network. The app listens on 127.0.0.1 and the tests talk only to it.

## Links

- Repository: https://github.com/Gsj0/e2e-api-ui
- Tags: #QA #Testing #E2E #APITesting
- Write-up: https://dev.to/usifz/my-end-to-end-suite-found-the-api-creating-two-orders-from-one-request-1joh
- Bluesky: https://bsky.app/profile/usifz.bsky.social/post/3n5ppbz2iz224
- X post: pending (X is quiet this week)
