<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

For local MySQL access, copy `.env.example` to `.env` and set `DATABASE_URL`
for your `khupho` database. The Prisma schema was introspected from the existing
database. Run `npx prisma db pull` to refresh it and `npm run prisma:generate`
to regenerate the client. Build and development start scripts generate it automatically.

Set `PORT` for the API listener and `FRONTEND_ORIGINS` to the comma-separated
HTTP(S) origins allowed to use browser CORS requests and the admin notification
WebSocket. Both values are required at startup. The example lists the local
frontend addresses. On the deployment, list the actual frontend origins and
set `API_ORIGIN` in the frontend environment to the backend address it can reach.

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## API reference

The Prisma migrations create the table for the **Giao diện** admin screen.
`GET /public/appearance` returns the active settings.
Administrators read or replace them with `GET /appearance` and
`PUT /appearance`. The JSON fields are `effect` (`off`, `spring`, `autumn`,
or `winter`) and `mourning` (boolean).

With the example environment, the API base URL is `http://localhost:3001`.
Paths below are relative to the API origin. The frontend can forward selected
routes through its own origin.

- IDs in path parameters and JSON are decimal strings representing positive
  unsigned 64-bit integers. Timestamps in responses are ISO 8601 strings.
- Send `Content-Type: application/json` for JSON writes. A PATCH body must
  contain at least one editable field. An omitted field keeps its current
  value. Send `null` only for fields documented as nullable.
- Administrative endpoints require the `access_token` cookie and the current
  `SUPER_ADMIN` role. A missing or invalid session returns `401`. A valid
  session with insufficient privileges returns `403`.
- Invalid fields or IDs return `400`, missing resources return `404`, and
  supported endpoints return `415` for an unexpected content type. A
  `204` response has an empty body.

### Root

| Endpoint | Access | Success |
| --- | --- | --- |
| `GET /` | Public | `200` with the string `Hello World!` |

## Authentication

Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to two different values in
`.env`. Each secret requires at least 32 bytes. Generate each value with
`node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
The MySQL `users.role` enum must include `USER` for public registration.
Registration hashes passwords with
scrypt, and login also accepts existing bcrypt hashes. Registration and login
each allow 10 requests per minute per IP address.

| Endpoint | Access | Input | Success |
| --- | --- | --- | --- |
| `POST /auth/register` | Public | JSON with `fullName` (1–100 characters), `email` (up to 191), and `password` (12–128) | `201` with `id`, `fullName`, `email`, and role `USER` |
| `POST /auth/login` | Public | JSON with `email` and `password` (1–128 characters) | `200` with `id`, `role`, and `full_name`. Sets both auth cookies. |
| `POST /auth/refresh` | `refresh_token` cookie | Empty body | `204`. Replaces the `access_token` cookie. |
| `GET /auth/me` | `access_token` cookie | — | `200` with `id`, `role`, and `full_name` |
| `POST /auth/logout` | Current browser session | JSON object `{}` | `204`. Clears both cookies in the browser. |

A duplicate registration email returns `409`. Invalid credentials or an
invalid refresh cookie return `401`. The login and registration limits
return `429` when exceeded.

Both cookies use `HttpOnly` and `SameSite=Strict`. The refresh cookie is scoped
to `/auth/refresh`. In production (`NODE_ENV=production`), both cookies use
`Secure`, so serve the API over HTTPS. Browser clients can call the API through
the same origin to have cookies handled automatically. Existing clients using
Bearer headers or refresh tokens in JSON need to sign in again using cookies.

The access token expires after 15 minutes. The refresh token is reusable until
it expires after 7 days. Refresh and `/auth/me` load the current user from
MySQL. JWTs store `id` as a string to preserve the full
range of MySQL `BIGINT UNSIGNED`.

## User management

All management endpoints require the access cookie of a current
SUPER_ADMIN. An invalid session returns 401. A signed-in user without that
role receives 403.

| Endpoint | Input | Success |
| --- | --- | --- |
| POST /users | JSON with fullName, email, password, and optional role (defaults to USER) | 201 with the new user |
| GET /users | | 200 with the user list |
| GET /users/:id | | 200 with the user |
| PATCH /users/:id | JSON with one or more of fullName, email, password, and role | 200 with the updated user |
| DELETE /users/:id | | 204 |

User IDs are decimal strings. Responses include id, fullName, email, role,
createdAt, and updatedAt. A missing user returns 404 and a duplicate email
returns 409.

`fullName` is 1–100 characters, `email` is a valid email of up to 191
characters, and `password` is 12–128 characters. `role` accepts `USER` or
`SUPER_ADMIN`. The list is ordered by ID ascending. Deletion can return
`409` if another record prevents it.

## Category management

All category endpoints require the access cookie of a current SUPER_ADMIN.
An invalid session returns 401 and a signed-in user without the role receives 403.

| Endpoint | Input | Success |
| --- | --- | --- |
| POST /categories | JSON with name and optional slug and logoUrl | 201 with the new category |
| GET /categories | | 200 with the category list |
| GET /categories/:id | | 200 with the category |
| PATCH /categories/:id | JSON with one or more of name, slug, and logoUrl | 200 with the updated category |
| DELETE /categories/:id | | 204 |

Category IDs are decimal strings. On creation, the API generates the slug
from the name when omitted, for example Điểm tin becomes diem-tin. Slugs use
lowercase letters, digits, and hyphens between segments. Renaming a category
preserves its slug unless a replacement slug is supplied. Set logoUrl to null
to remove the logo reference.
A missing category returns 404. Duplicate names or slugs and deletion of a
category referenced by posts return 409.

`name` and `slug` accept 1–150 characters. `logoUrl` accepts a string of
1–500 characters or `null`. Category objects contain `id`, `name`, `slug`,
`logoUrl`, `createdAt`, and `updatedAt`. The list is ordered by ID ascending.

## Post management

All post endpoints require the access cookie of a current SUPER_ADMIN.
An invalid session returns 401 and a signed-in user without the role receives 403.

| Endpoint | Input | Success |
| --- | --- | --- |
| POST /posts | JSON with title, content, categoryId, and optional authorId, thumbnailUrl, and imageUrls | 201 with the new post |
| GET /posts | | 200 with the posts, newest published first |
| GET /posts/:id | | 200 with the post |
| PATCH /posts/:id | JSON with one or more editable fields | 200 with the updated post |
| DELETE /posts/:id | | 204 |
| POST /posts/editor | Multipart post metadata and selected images | 201 with the new post |
| PATCH /posts/:id/editor | Multipart post edits and selected images | 200 with the updated post |

Post, category, and author IDs use decimal strings. On creation, authorId
defaults to the signed-in administrator. Use null to clear the author or
thumbnail. Passing imageUrls on PATCH replaces the gallery in the supplied
order. An empty array clears it. A missing post returns 404 and an invalid
category or author reference returns 409.

`title` accepts 1–255 characters. `content` must contain non-whitespace
text. `thumbnailUrl` accepts up to 500 characters, and `imageUrls` is an
array of URL strings of up to 500 characters each. Post objects contain
`id`, `categoryId`, `authorId`, `title`, `content`, `thumbnailUrl`,
`imageUrls`, `likesCount`, `publishedAt`, `createdAt`, and `updatedAt`.

The editor endpoints require `X-Requested-With: XMLHttpRequest`. Send
post fields as a JSON string in `payload` and repeat the multipart
`images` field for each new file. Up to 10 new files can be attached per
request, with a 2 MiB limit per input image and per converted WebP.
`POST /posts/editor` assigns the signed-in account as the author.

Use `gallery` to specify image order and `cover` for the thumbnail. A
new image is referenced by its zero-based index in the uploaded files.
When editing, a URL already on the same post can identify a retained image.
Omit a media field on PATCH to leave it as is, send `gallery: []` to clear
the album, or send `cover: null` to clear the thumbnail. For two new files,
the media portion of the payload can be `"gallery": [0, 1], "cover": 1`.

## Post image management

All post image endpoints and uploaded files require the access cookie of a
current SUPER_ADMIN. IDs are decimal strings.

| Endpoint | Input | Success |
| --- | --- | --- |
| POST /posts/:postId/images | Multipart with one or more files named images | 201 with an array of image records |
| GET /posts/:postId/images | | 200 with the gallery in display order |
| GET /posts/:postId/images/:imageId | | 200 with the image record |
| PATCH /posts/:postId/images/:imageId | JSON with imageUrl or sortOrder | 200 with the updated image record |
| DELETE /posts/:postId/images/:imageId | | 204 |
| GET /uploads/post-images/:filename | Server-generated PNG or WebP filename from the returned `imageUrl` | 200 with `image/png` or `image/webp` |

Send X-Requested-With: XMLHttpRequest with the upload. Repeat the images
field for multiple files. One request accepts up to 10 files, and each
input file and converted WebP must be at most 2 MiB (2,097,152 bytes).
Oversized files return 413 and unsupported images return 415. Uploads are
appended to the gallery in request order.

Each image record contains `id`, `postId`, `imageUrl`, `sortOrder`, and
`createdAt`. PATCH accepts `imageUrl` (1–500 characters) or `sortOrder`
(an integer from 0 to 4294967295). A missing post, image, or file returns
`404`. Upload requests missing the required header return `403`.

With `STORAGE_DRIVER=local`, image and PDF uploads are stored on disk. Set
`POST_IMAGE_UPLOAD_DIR` and `RESOLUTION_UPLOAD_DIR` to override the directories
in `.env.example`.

With `STORAGE_DRIVER=r2`, set `R2_ENDPOINT`, `R2_BUCKET`,
`R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` for the API. Use a private bucket
and a separate bucket and access key for each environment. The API serves the
same file URLs after the switch. Files already on disk must be uploaded again
or copied to the bucket as `post-images/<filename>` or
`resolutions/<filename>` to remain accessible in R2 mode.

Read the converted bytes from the returned imageUrl. Deleting a gallery
record leaves the underlying file available to other posts that reference it.

## Comment management

All comment endpoints require the access cookie of a current SUPER_ADMIN.
Post and comment IDs are decimal strings.

| Endpoint | Input | Success |
| --- | --- | --- |
| POST /posts/:postId/comments | JSON with fullName, phone and content | 201 with the new comment |
| GET /posts/:postId/comments | | 200 with the comments, newest first |
| GET /posts/:postId/comments/:commentId | | 200 with the comment |
| PATCH /posts/:postId/comments/:commentId | JSON with one or more of fullName, phone and content | 200 with the updated comment |
| DELETE /posts/:postId/comments/:commentId | | 204 |

Names support Unicode letters and ordinary name separators. The API rejects
numeric names, other symbols and names made from a single repeated letter.
Valid Vietnamese phone numbers are stored in +84 format. For each post and
phone number, matching content within 10 minutes returns 409, and a fourth
comment within one minute returns 429.

The body accepts `fullName` (1–150 characters), `phone` (up to 40 before
normalization), and `content` (1–16000). Comment objects contain `id`,
`postId`, `fullName`, `phone`, `content`, `likesCount`, `createdAt`,
and `updatedAt`. A missing post or a comment outside that post returns
`404`.

## Feedback, resolution, and banner management

All endpoints in this section require the access cookie of a current
SUPER_ADMIN. Detail, update, and delete requests return `404` for a missing
record.

Send at least one editable field on PATCH. Use null to clear a feedback
imageUrl. Image and PDF fields accept HTTP(S) URLs or root-relative paths
of up to 500 characters.

### Feedback

| Endpoint | Input | Success |
| --- | --- | --- |
| `POST /feedbacks` | JSON with `title`, `content`, `senderName`, `senderPhone`, `location`. Optional `imageUrl` and `status`. | `201` with the new feedback |
| `GET /feedbacks` | — | `200` with feedback, newest first |
| `GET /feedbacks/:id` | — | `200` with the feedback |
| `GET /feedbacks/:id/images/:imageId` | Feedback ID and image ID | `200` with private `image/png` or `image/webp` bytes |
| `PATCH /feedbacks/:id` | One or more creation fields | `200` with the updated feedback |
| `DELETE /feedbacks/:id` | — | `204` |

Feedback status is PENDING, PROCESSING, or RESOLVED and starts as PENDING
by default. The API applies the same name and Vietnamese phone validation
as comments. The same phone, title, content, and location within 10 minutes
returns 409. A fourth feedback submission from the same phone within one
minute returns 429. A retryable database conflict that persists returns
`503`.

`title` and `location` accept 1–255 characters, `content` accepts 1–16000,
`senderName` accepts 1–150, and `senderPhone` accepts up to 40 before
normalization. Feedback objects contain `id`, `title`, `content`,
`imageUrl`, `imageUrls`, `senderName`, `senderPhone`, `location`, `status`,
`createdAt`, and `updatedAt`.

### Public feedback submission

| Endpoint | Access | Input | Success |
| --- | --- | --- | --- |
| `POST /public/feedbacks` | Public | JSON or multipart with `title`, `content`, `senderName`, `senderPhone`, and `location`. Repeat the multipart `images` file field for multiple photos. | `201` with `id` and status `PENDING` |

The public form sends a typed address or GPS coordinates as the `location`
string. The API accepts up to 10 optional images. Each input and converted
WebP must be smaller than 2 MiB (2,097,152 bytes). The API returns `413` for
oversized files and `415` for unsupported image data. The same sender
validation and duplicate limits apply, and the public endpoint also limits
requests to 10 per minute per API client IP. The database stores original
PNG bytes or converted WebP bytes for access through the private image endpoint.

Apply the additive schema update to an existing database before deploying:

~~~bash
npx prisma db execute --file prisma/sql/add-feedback-images.sql
npm run prisma:generate
~~~

### Work schedules

Open `/admin/work-schedules` to manage work schedules. All endpoints require
an authenticated `SUPER_ADMIN` account.

| Endpoint | Input | Success |
| --- | --- | --- |
| `POST /work-schedules` | JSON with `workDate` and `title`. Optional `startTime`, `content`, `priority`, and `status`. | `201` with the new schedule |
| `GET /work-schedules` | Optional `page` for pagination at 10 entries per page | `200` with the list or a page of schedules |
| `GET /work-schedules/:id` | — | `200` with the schedule |
| `PATCH /work-schedules/week-status` | JSON with `weekStart` (Monday, `YYYY-MM-DD`) and `status` (`done` or `pending`) | `200` with `count` of changed schedules and the week's `items` |
| `PATCH /work-schedules/:id` | JSON with one or more schedule fields | `200` with the updated schedule |
| `DELETE /work-schedules/:id` | — | `204` |

Use `YYYY-MM-DD` for `workDate` and `HH:mm` or `HH:mm:ss` for `startTime`.
Responses use `HH:mm:ss`. Set `startTime` or `content` to `null` to clear it.
Priorities are `low`, `medium` (default), and `high`. Use `PATCH` with
`status: "done"` to complete a schedule or `status: "pending"` to reopen it.

For an existing database that needs the table, apply the additive schema update:

~~~bash
npx prisma db execute --file prisma/sql/add-work-schedules.sql
~~~

### Resolutions

| Endpoint | Input | Success |
| --- | --- | --- |
| `POST /resolutions` | JSON with `title` (1–255 characters) and `pdfUrl`. Optional `issuedAt`. | `201` with the new resolution |
| `GET /resolutions` | — | `200` with resolutions, newest issuance first |
| `GET /resolutions/:id` | — | `200` with the resolution |
| `PATCH /resolutions/:id` | One or more of `title`, `pdfUrl`, and `issuedAt` | `200` with the updated resolution |
| `DELETE /resolutions/:id` | — | `204` |

Resolution issuedAt accepts an ISO date or a timestamp with a timezone.
For example, use `2026-12-02` or `2026-12-02T08:00:00+07:00`. The
database supplies the current time when it is omitted. Resolution objects
contain `id`, `title`, `pdfUrl`, `likesCount`, `issuedAt`, `createdAt`,
and `updatedAt`.

### Banners

| Endpoint | Input | Success |
| --- | --- | --- |
| `POST /banners` | JSON with `imageUrl` and optional `status`. | `201` with the new banner |
| `GET /banners` | — | `200` with banners, newest first by ID |
| `GET /banners/:id` | — | `200` with the banner |
| `PATCH /banners/:id` | `imageUrl`, `status`, or both | `200` with the updated banner |
| `DELETE /banners/:id` | — | `204` |

Banner status is `active` or `off`, with `active` as the default.
Banner objects contain `id`, `imageUrl`, `status`, `createdAt`, and
`updatedAt`. The public endpoint returns the ID and image URL for active
banners, newest first.

For databases with the old banner columns, apply [the banner schema update](prisma/sql/refactor-banners.sql)
before deploying this API. The update removes the stored destination and
manual order values.

### Popup notifications

The admin page uses the existing Prisma `popup_notifications` table.
It lists records with `GET /popup-notifications?page=1`, creates them
with `POST /popup-notifications/editor`, updates them with
`PATCH /popup-notifications/:id/editor`, and removes them with
`DELETE /popup-notifications/:id`. The editor endpoints take a multipart
`payload` JSON field and an optional image in `file`, with
`X-Requested-With: XMLHttpRequest`. The JSON includes `title`,
optional `content`, `status` (`active` or `off`), and the timestamps
`startAt` and `endAt`. Send an explicit time zone in timestamps.
`endAt: null` keeps the popup open-ended. Send both timestamps when
changing the schedule, or `removeFile: true` to remove an existing image.

`GET /public/popup-notifications/active` returns `{ popup: null }` or
the newest enabled popup whose start has passed and whose end has not.
The response contains `id`, `title`, `content`, and `imageUrl`.
Uploaded images use `GET /public/popup-notifications/images/:filename`
while the popup is within its display window.

## Image conversion

Call `prepareImage` in `src/common/image.ts` to get the image bytes and file
extension. It detects the input format from its contents and preserves
the original PNG bytes. JPEG and other supported inputs are converted to
WebP at quality 80.

## Admin text to speech

`npm ci` installs the Node.js speech client along with the other API dependencies.
The `only-allow` package supplies the command used by `msedge-tts` during installation.

| Endpoint | Access | Input | Success |
| --- | --- | --- | --- |
| `POST /speech` | `SUPER_ADMIN` | JSON with `text` and optional `voice`, `rate`, and `merge` | `200` with an MP3 or ZIP attachment |

~~~json
{
  "text": "Xin chào khu phố.",
  "voice": "vi-VN-HoaiMyNeural",
  "rate": 10,
  "merge": true
}
~~~

Only text is required, with a limit of 20,000 characters per request.
The defaults are Hoai My, a 10% speed increase, and merged MP3 output.
Choose `vi-VN-NamMinhNeural` for the male voice. The rate is an integer
from −50 to 100. With `merge: true`, the attachment is `giong-noi.mp3`
with type `audio/mpeg`. With `merge: false`, it is `giong-noi.zip` with
type `application/zip`, containing numbered MP3 parts. Long text is split into
segments sized for the speech service, with splits at word boundaries when possible.

Synthesis returns `429` when both request slots are busy, `502` when audio
generation fails, `503` when the request is cancelled, and `504` when
the operation exceeds three minutes.

The API sends text to Microsoft's online Edge TTS service and requires
outbound internet access. The API buffers the result in memory, returns it
as a download, and keeps no database or disk copy.

## Public news

The frontend reads these endpoints without a session. The post endpoints
only return articles whose publication date has passed.

| Endpoint | Response |
| --- | --- |
| GET /public/news/categories | Category names, slugs, and optional logo URLs |
| GET /public/news/categories/:slug | Category and its published article summaries |
| GET /public/news/posts | Up to six of the newest published articles |
| GET /public/news/categories/:slug/posts/:id | Published article, category, and ordered image URLs |
| GET /public/news/images/:filename | PNG or WebP referenced by a category logo, published article, or active banner |

The administrative endpoints retain their SUPER_ADMIN requirement.

Each category contains `slug`, `name`, and `logoUrl`. Category detail
adds `posts`. A post summary contains `id`, `title`, `publishedAt`,
and `thumbnailUrl`. The latest-post list also includes `category`.
Article detail includes `category`, `content`, and `imageUrls` in
gallery order. A missing category or article, an article outside its
category, or an image without a public reference returns `404`.

Set `REDIS_URL` on the backend to enable the 60-second cache for published
article content and the first 20 unfiltered listing pages. Article detail
checks publication and reads likes and comments from MySQL even on cache hits.
Successful article writes and category edits or deletion invalidate the
backend cache. Without Redis, reads fall back to MySQL. Set the connection
secret in the host environment or in the ignored local `.env` file.

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

### GitHub Actions

The [API workflow](.github/workflows/ci-cd.yml) installs dependencies with Node.js 24,
generates Prisma Client as part of the build, and runs lint, unit, and e2e tests
on pull requests and pushes targeting `main`.

To enable production deployment, set the repository Actions variable
`DEPLOY_ENABLED` to `true`. In the GitHub environment named `production`,
set the secret `DEPLOY_HOOK_URL` to your hosting service's HTTPS deploy hook
for this repository's `main` branch. After CI passes on `main`, the workflow
sends a POST request to that hook. The hosting service performs the deploy.
Check its deployment logs for the final result.

Set `DATABASE_URL` on the API service to the MySQL connection string issued by
Vibe Host. Set `PORT` to the port configured in the hosting panel, set the JWT
secrets and storage variables, and allow the deployed frontend with
`FRONTEND_ORIGINS=https://khupho-fe.n1.tinhgon.xyz`. Use
`https://khupho34-be.n1.tinhgon.xyz` as the frontend's `API_ORIGIN`.

### Apply MySQL migrations

CI applies the committed migrations to a fresh MySQL service. The first
production migration creates the application tables on an empty database.

- **MySQL reachable from GitHub Actions.** Set `DATABASE_URL` as a secret in the
  GitHub `production` environment. The workflow applies pending migrations
  before calling the deploy hook. Use `npm run start:prod` on the API host.
- **MySQL reachable only from Vibe Host.** Set the API service start command to
  `npm run start:deploy` and install with `npm ci --include=dev` so the Prisma
  CLI is available at startup. Include `prisma.config.ts` and `prisma/` in the
  deployed files. Set the repository Actions variable `PRISMA_MIGRATE_ON_HOST`
  to `true` once the hosting command is configured. Prisma then uses the API
  service's `DATABASE_URL` before Nest starts. The same command works for
  manual deployments from the hosting panel.

If the production database already has tables from `db push` or a backup,
verify it matches the initial migration before marking that migration as
applied with `npx prisma migrate resolve --applied 0_init`. Run this once from
an environment that can reach the database. An empty database can apply the
migration directly. The migration creates the schema, so import the original
data separately if you need existing records.

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand: create an application and an API key at [observe.nestjs.com](https://observe.nestjs.com), and set the pair as `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment the app runs in.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
