# Preview API for headless frontends

How a headless frontend (Vite + React, Next.js, Astro) gets the visual editor's unsaved draft. The
messages between the backoffice and the page are in `frontend-protocol.md`; this file covers only
the HTTP side. Razor sites need none of it: they keep the session token and viewer cookie.

## Setup

The host calls `.AddDeliveryApi()` before `.AddComposers()`, as Umbraco's templates do. Binbraco
wraps the Delivery API's preview service when composers run, so a later `.AddDeliveryApi()` would
replace the wrapper and every draft would build to `null`.

Each site root that a frontend renders is listed under `Binbraco:Frontends`:

```json
"Binbraco": {
  "Frontends": [
    { "RootKey": "591beac8-97f7-4be4-893b-3e6615fce2e6", "Url": "https://www.example.is" }
  ]
}
```

- `RootKey` is the key of a document. That document and everything under it go to the frontend;
  when roots are nested, the nearest wins. Any other document previews through Razor.
- `Url` is where the frontend is served. Its origin (scheme, host and port) is the only origin the
  preview endpoints answer cross-origin, and the only origin the backoffice sends messages to. A
  path in it is kept in frame URLs.

No `Frontends` means Razor everywhere, exactly as before.

The frontend must be served over HTTPS when the backoffice is, because an HTTPS page cannot frame an
HTTP one, and every preview response it serves must carry
`Content-Security-Policy: frame-ancestors <backoffice origin>`.

## Flow

1. The backoffice posts the session with `"frame": true` when it loads the frame. For a document
   under a configured root it gets back
   `{frontend Url}{route.path}?binbraco-preview=<ticket>`.
2. The frontend takes the ticket from its URL and exchanges it for a credential and the backoffice
   origin.
3. The frontend reads the draft with the credential, as often as it needs to, for as long as the
   session lives.

```
backoffice ──POST sessions {frame:true}──▶ CMS            (backoffice auth)
backoffice ◀── url: https://fe/path?binbraco-preview=T ──
frame loads https://fe/path?binbraco-preview=T
frontend ──POST /umbraco/binbraco/preview/exchange {ticket:T}──▶ CMS
frontend ◀── {credential:C, backofficeOrigin} ──
frontend ──GET /umbraco/binbraco/preview/content  Authorization: Bearer C──▶ CMS
frontend ◀── Delivery API item, stamped ──
```

## Endpoints

### `POST /umbraco/binbraco/api/v1/visual-editor/sessions`

The existing backoffice endpoint, behind backoffice authentication. It now takes one more field and
returns one more.

Request:

```json
{ "documentKey": "…", "culture": null, "name": "…", "values": [], "frame": true }
```

`frame` asks for a frame URL for a headless frontend, which spends a ticket. Send it only when the
frame is (re)loaded: the frame keeps its credential across edits, so an edit needs no new ticket.
Razor ignores it.

Response:

| Field | Razor document | Document under a configured root |
| --- | --- | --- |
| `url` | `<path>?binbraco-preview=<token>`: the document's own path, or `/` when it has no URL yet, so a form or link asking for the page again stays on it | The frame URL with a fresh ticket when `frame` was `true`, otherwise `null` |
| `publishedUrl` | The live page, for Changes, when published | `null`: headless Changes is phase 6 |
| `frontendOrigin` | `null` | The frontend's origin: the only `postMessage` target |

A document under a configured root does not need a template. `route.path` comes from the Delivery
API's route builder in preview mode, so a document that has never been published gets
`/preview-<key>/`, or without the trailing slash when `AddTrailingSlash` is off. The frontend's
catch-all route must therefore accept any path while previewing. The status is `409` when the
Delivery API gives the document no route, for example when its type is disallowed there.

A user who may browse the document but not update it gets a session of the document as saved,
whatever values they post, as on Razor.

### `POST /umbraco/binbraco/preview/exchange`

No backoffice authentication. Called server-to-server by Next and Astro, or from the browser with
CORS by Vite.

Request:

```json
{ "ticket": "<the binbraco-preview query value>" }
```

Response `200`:

```json
{ "credential": "F70B…A152", "backofficeOrigin": "https://cms.example.is" }
```

`backofficeOrigin` is the origin the editor opened the backoffice on, taken from the request that
created the session. The page client talks only to it and accepts messages only from it.

| Status | When |
| --- | --- |
| `401` | The ticket is unknown, already spent, older than 60 seconds, or its session has expired |
| `400` | The body has no `ticket` |

### `GET /umbraco/binbraco/preview/content`

No backoffice authentication. Requires `Authorization: Bearer <credential>`.

Returns the session's document, with its unsaved values laid over the saved draft, in the Delivery
API's content item shape, exactly as `GET /umbraco/delivery/api/v2/content/item/{id}` would return it
with `Preview: true`. The path the frontend is rendering does not matter: it always gets the
session's document.

Query parameters are the Delivery API's v2 ones:

- `expand`, for example `properties[$all]` or `properties[featured]`.
- `fields`, for example `properties[title,blocks]`.

The culture is the session's culture; `Accept-Language` is ignored. Other documents fetched by the
frontend from the real Delivery API stay published, as on Razor.

Every object the editor can open carries `"binbraco": true`: the root item, and the `content` and
`settings` of every block, nested blocks and blocks in rich text included. Picked content, links and
media do not, because they are other items. The frontend's `bbField` and `bbBlock` helpers emit
markers only for stamped objects, so published data never gets them.

```json
{
  "contentType": "home",
  "name": "DRAFT NAME",
  "route": { "path": "/", "queryString": null, "startItem": { "id": "…", "path": "tessel-stone" } },
  "id": "591beac8-…",
  "properties": {
    "blocks": {
      "items": [
        {
          "content": { "contentType": "heroBlock", "id": "4bd02156-…", "properties": { "eyebrow": "DRAFT BLOCK eyebrow" }, "binbraco": true },
          "settings": null
        }
      ]
    }
  },
  "cultures": {},
  "binbraco": true
}
```

| Status | When |
| --- | --- |
| `401` with `WWW-Authenticate: Bearer` | No credential, an unknown one, or its session has expired |
| `404` | The document no longer exists or the Delivery API cannot build it |

## Lifetimes

| Secret | Lifetime | Use |
| --- | --- | --- |
| Ticket | 60 seconds, single-use | Only in the frame URL. Of two concurrent exchanges, one wins |
| Credential | Until 30 minutes pass without it or the session being used | Read-only, one session |
| Session | 30 minutes sliding, renewed by each edit and each read | Shared with Razor |

The credential follows the session as it is edited: the same credential reads each new draft. It
expires with the session, and a new frame load exchanges a new ticket.

Sessions, tickets and credentials live in the CMS's memory cache. A load-balanced CMS without
sticky sessions would lose them between instances.

## CORS and headers

CORS is answered on these two endpoints only, and only for configured frontends' origins. A request
from any other origin gets no `Access-Control-*` headers, so the browser refuses it. Preflights
are answered `204` with `Authorization` and `Content-Type` allowed, methods `GET` and `POST`, and a
10 minute max age. Credentials mode is not allowed: the credential travels in the `Authorization`
header, never in a cookie to the CMS. Nothing under the management API changes.

Every response, including errors, carries `Cache-Control: no-store`, `X-Robots-Tag: noindex`,
`Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` and `Vary: Origin`.

## Security

- Only the ticket ever appears in a URL, and it is spent within 60 seconds. The credential travels
  in a header or, for Next and Astro, in the frontend's own cookie.
- Tickets and credentials are stored and looked up by their SHA-256 hash, so a lookup's timing says
  nothing about the secret, and neither can be used as a Razor session token.
- A credential reads one session's document. Nothing it can call writes anything.
- The real Delivery API key is never involved, and the Delivery API itself stays as configured.

## What a frontend must do

- Accept any path in preview, including `/preview-<key>/`.
- Read `binbraco-preview` from the URL and exchange it once, at once.
  - Vite: exchange from the browser and keep the credential in memory only.
  - Next and Astro: exchange in middleware, put the credential in a
    `Secure; HttpOnly; SameSite=None; Partitioned` cookie and redirect to the URL without the
    ticket.
- Fetch the document from `/umbraco/binbraco/preview/content` instead of the Delivery API while
  previewing, passing `expand` and `fields` as it would to the Delivery API.
- Send `Content-Security-Policy: frame-ancestors <backofficeOrigin>` on preview responses.
- Talk to the backoffice only at `backofficeOrigin`.
