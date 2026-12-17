# johanbaskovec.fr

The personal website: a fake terminal, as if the visitor had just logged in to
the server over SSH. On phones it looks like a tmux session. No frontend
framework, no build step: plain ES modules in `static/`, served by a small
Axum app.

The first time in a browser tab, the visitor sees a grey laptop in 3D, in a
neon city, with "Click to power on" (Enter or Space work too). It lights up,
the camera flies into its screen, and the screen becomes the page: the laptop
boots Arch Linux in the terminal (with a few lines that aren't quite real),
logs in by itself, then types `ssh user@johanbaskovec.fr` as before. On this
first visit, only the "Skip ->" button in the bottom-right corner skips it
(keys and taps don't). Reloading, or opening another page in the same
tab, goes straight to the site (`sessionStorage`). Without WebGL, the boot
starts without the laptop. After `exit`, `reboot` reboots the laptop and
`poweroff` turns it off, back to the 3D view; on the "server" they are refused.

## Without JavaScript

Every page also exists as plain HTML, for visitors without JavaScript, search
engines and link previews: `/en/`, `/en/help`, `/en/resume`, `/en/contact`,
`/en/projects`, `/en/legal`, `/en/privacy`, and `/fr/`, `/fr/aide`, `/fr/cv`,
`/fr/contact`, `/fr/projets`, `/fr/mentions_legales`, `/fr/confidentialite`
(`/` and `/cv` use the browser's language). Links are real links, the prompt is
a form (`/run?cmd=whoami`), and the contact form posts normally. With
JavaScript, the terminal replaces the HTML and plays the animation.

That HTML is the terminal itself, run once in headless Chromium with no
animation (`prerender/prerender.py`), saved in `prerendered/` and compiled into
the binary. **After changing anything in `static/`, run `prerender/build.sh`**
(it builds, pre-renders, and builds again), then commit `prerendered/` too.
It also makes `static/og.png`, the link preview image (it shows the kernel and
distribution of the machine it runs on: don't commit one made elsewhere than
the server). New files in `static/` must also be listed in `ASSETS`
(`src/main.rs`): they are compiled into the binary.

`/sitemap.xml` (every page and its translation, except the empty projects
page) and `/robots.txt` are generated in `src/pages.rs`.

## Files

| File                  | What                                                          |
|-----------------------|---------------------------------------------------------------|
| `static/terminal.js`  | The terminal: printing lines one by one, prompt, history, Tab |
| `static/commands.js`  | The commands (help, resume, contact...), login, tmux bar       |
| `static/text.js`      | All the text, in English and French. Edit the resume here     |
| `static/banner.js`    | The big ASCII-art title, in several widths (made with figlet) |
| `static/laptop.js`    | The 3D laptop and the flight into its screen (Three.js)        |
| `static/boot.js`      | The laptop's boot and shutdown, printed in the terminal         |
| `static/vendor/`      | Three.js (a minified subset) and the Orbitron font, see its README |
| `src/contact.rs`      | `POST /api/contact`: checks and stores messages               |
| `src/mailer.rs`       | Sends stored messages by e-mail, retries until it works       |
| `src/main.rs`         | `GET /api/info` (kernel, distro, visitor IP), static files    |
| `src/pages.rs`        | The HTML version: pages, `/run`, contact form without JavaScript |
| `prerender/`          | Makes the HTML version from the terminal (see above)          |

Text markup in `text.js`: `[[command]]` or `[[command|label]]` is a clickable
command, `<<https://...|label>>` a link, `~~text~~` strikethrough, `**text**` bold.

## Contact messages

Every message is saved in the `messages` table first, then e-mailed. If sending
fails (or e-mail isn't set up yet), it is retried later with growing delays
(up to every 6 hours), so nothing is lost. Visitor IPs are kept 30 days for
rate limiting (5 messages per hour per IP, 100 per day in total), then erased.
Sent messages are deleted from the database after 12 months (the e-mail stays in
the mailbox), as the `privacy` page says: update it if this changes.

    sqlite3 /var/lib/site/site.db "SELECT created_at, name, email, sent_at, last_error FROM messages ORDER BY id DESC LIMIT 10"

E-mail goes through OVH's SMTP server, logged in as an OVH mailbox: the domain's
SPF record only allows OVH to send mail for johanbaskovec.fr.

| Variable             | Default                     |                                       |
|----------------------|-----------------------------|---------------------------------------|
| `SMTP_HOST`          | (unset: only store)         | `ssl0.ovh.net`                        |
| `SMTP_PORT`          | 465 (tls), 587 (starttls)   |                                       |
| `SMTP_SECURITY`      | `tls`                       | `tls`, `starttls` or `none` (tests)   |
| `SMTP_USERNAME`      | (none)                      | The mailbox to log in as              |
| `SMTP_PASSWORD_FILE` | systemd credential `site-smtp-password` |                           |
| `MAIL_FROM`          | `SMTP_USERNAME`             |                                       |
| `MAIL_TO`            | (required with SMTP_HOST)   | `contact@johanbaskovec.fr`            |

The password file, `/etc/credstore/site-smtp-password` (root, mode 600), is
passed to the service by systemd (`ImportCredential=` in `deploy/site.service`).
After creating or changing it: `systemctl restart site`.

If messages stay unsent for over an hour, `deploy/mail-alert/` sends a push
notification to the phone (ntfy, on the same server), once a day while it lasts
and once more when it works again. Installed as
`/usr/local/bin/contact-mail-alert` with `contact-mail-alert.{service,timer}` in
`/etc/systemd/system/` (checks every 15 minutes).

## Test

    prerender/build.sh
    [BROWSER=firefox] /root/e2e-venv/bin/python e2e/test_site.py target/debug/site [screenshot-dir]

It runs the app with a temporary database and a fake mail server, with and
without JavaScript.

## Dev site

Every push or merge to the `dev` branch is tested by GitHub
(`.github/workflows/dev.yml`) and, if that passes, appears on
https://dev.johanbaskovec.fr (password) within a few minutes. How that works:
`deploy/dev/README.md` in the [cloud](https://github.com/JohanBaskovec/cloud)
repository. Going live is separate: merge `dev` into `main`, then deploy:

## Deploy

    git push origin origin/dev:main   # exactly what was tested on the dev site
    deploy-live site                  # on the server

This takes the program that GitHub tested and that already runs on the dev site,
makes a backup and goes back by itself if the site doesn't answer. See
`deploy/live/README.md` in the cloud repository.

`deploy/site.service` goes in `/etc/systemd/system/`. The app listens on
127.0.0.1:3003 behind nginx; the nginx config (TLS, rate limit on
`/api/contact`) is part of the server setup, not this repository.

The site runs as a user of its own, `website`, not as the apps' `webapps`: it
can't read their databases. Made once, as root (the dev site has the same with
`website-dev`, see `deploy/dev/README.md` in the cloud repository):

    useradd --system --no-create-home --shell /usr/sbin/nologin website
    systemctl stop site contact-mail-alert.timer
    # the new deploy/site.service and deploy/mail-alert/contact-mail-alert.service in /etc/systemd/system/, then:
    chown -R website:website /var/lib/site /var/lib/contact-mail-alert
    systemctl daemon-reload && systemctl start site contact-mail-alert.timer

Its nightly backup has a unit of its own too (`backup-site`, in the cloud
repository's `deploy/backup/`).
