# End-to-end scenarios

6 scenarios, 6 passed, 0 failed.

| scenario | what it proves | result |
| --- | --- | --- |
| create an order through the form | the hidden token, the cookie jar and the 303 all work end to end | pass: order ord_1 created and listed |
| submit the same form twice | the one-use token stops a double submit from creating two orders | pass: second submit rejected, one order stored |
| post the same order twice to the API with one idempotency key | a retried API request does not create a second order | pass: retry returned 200 for the same order |
| create an order with a missing customer | validation happens on the server and no order is stored | pass: rejected with the field name, nothing stored |
| open an order that does not exist | a missing order is a 404 page, not a 200 with an empty body | pass: 404 |
| read the API list after a form post | the page and the API read the same store | pass: API and page agree |

Each scenario runs against a fresh app on its own port, with its own cookie jar.
