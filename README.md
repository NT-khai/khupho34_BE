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

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Authentication

Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to two different values in
`.env`. Each secret requires at least 32 bytes. Generate each value with
`node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
For an existing database that only supports the `SUPER_ADMIN` role, run
`npx prisma db execute --file prisma/sql/add-user-role.sql` once to add the
`USER` role used by public registration. Registration hashes passwords with
scrypt, and login also accepts existing bcrypt hashes. Registration and login
each allow 10 requests per minute per IP address.

| Endpoint | Input | Response |
| --- | --- | --- |
| `POST /auth/register` | JSON with `fullName`, `email`, and `password` (12–128 characters) | `201` with `id`, `fullName`, `email`, and `role`. |
| `POST /auth/login` | `application/json` with `email` and `password` | `200` with `id`, `role`, and `full_name`. Sets both auth cookies. |
| `POST /auth/refresh` | `refresh_token` cookie, empty body | `204`. Replaces the `access_token` cookie. |
| `GET /auth/me` | `access_token` cookie | `200` with `id`, `role`, and `full_name` |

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

Post, category, and author IDs use decimal strings. On creation, authorId
defaults to the signed-in administrator. Use null to clear the author or
thumbnail. Passing imageUrls on PATCH replaces the gallery in the supplied
order. An empty array clears it. A missing post returns 404 and an invalid
category or author reference returns 409.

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

Send X-Requested-With: XMLHttpRequest with the upload. Repeat the images
field for multiple files. One request accepts up to 10 files, and each
input file and converted WebP must be at most 2 MiB (2,097,152 bytes).
Oversized files return 413 and unsupported images return 415. Uploads are
appended to the gallery in request order.

Files are stored under uploads/post-images by default. Set
POST_IMAGE_UPLOAD_DIR to a persistent directory in a deployment.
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

## Feedback, resolution, and banner management

All endpoints in this section require the access cookie of a current
SUPER_ADMIN. Each resource supports POST and GET on its collection path,
and GET, PATCH, and DELETE on its path with a decimal ID. Creation returns
201, reading and updating return 200, and deletion returns 204.

| Collection | Required fields on create | Optional fields |
| --- | --- | --- |
| /feedbacks | title, content, senderName, senderPhone, location | imageUrl, status |
| /resolutions | title, pdfUrl | issuedAt |
| /banners | imageUrl | linkUrl, status, sortOrder |

Send at least one editable field on PATCH. Use null to clear a feedback
imageUrl or banner linkUrl. Image, PDF, and destination fields accept
HTTP(S) URLs or root-relative paths.

Feedback status is PENDING, PROCESSING, or RESOLVED and starts as PENDING
by default. The API applies the same name and Vietnamese phone validation
as comments. The same phone, title, content, and location within 10 minutes
returns 409. A fourth feedback submission from the same phone within one
minute returns 429. The list is newest first.

Resolution issuedAt accepts an ISO date or a timestamp with a timezone.
The database supplies the current time when it is omitted. Resolutions
are listed by issuance date, newest first. Banner status is active or off,
with active as the default. Banners are listed by ascending sortOrder.

## Image conversion

Call convertImageToWebp in src/common/image.ts with the image bytes. It returns
WebP bytes to store with the .webp extension and image/webp content type. The
converter detects the input format from its contents. PNG uses lossless
encoding. JPEG and other supported inputs use lossy encoding at quality 80.

## Admin text to speech

Install the worker dependency on the API host with Python 3.9 or later.

~~~bash
python -m pip install -r requirements.txt
~~~

Set SPEECH_PYTHON to use a particular Python executable, such as a virtual
environment's interpreter. For Next.js on port 3000, set PORT=3001 locally.

POST /speech requires the SUPER_ADMIN access cookie and accepts JSON.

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
Choose vi-VN-NamMinhNeural for the male voice. Set merge to false for a ZIP
of MP3 parts of up to 5,000 input characters each.

The worker sends text to Microsoft's online Edge TTS service and requires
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
| GET /public/news/images/:filename | WebP referenced by a category logo or published article |

The administrative endpoints retain their SUPER_ADMIN requirement.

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
