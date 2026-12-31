# NF Extension sync server

Keeps settings and favorites for people who log in with Twitch. It is one file, [`worker.js`](worker.js), running on Cloudflare Workers with a D1 database. There are no secrets to keep: the login uses PKCE, so there is no Twitch client secret.

## Setup

You can do all of this in the browser.

### 1. Database

In the [Cloudflare dashboard](https://dash.cloudflare.com), create a **D1** database called `nf-extension-sync`. Open its **Console** and run the statements in [`schema.sql`](schema.sql).

### 2. Worker

1. Create a **Worker** called `nf-extension-sync` and deploy the example it offers.
2. Choose **Edit code**, replace everything with the contents of `worker.js`, and deploy.
3. In the Worker's settings, add a **D1 binding** named `DB` that points to the database.
4. Note the Worker's address, like `https://nf-extension-sync.<your-name>.workers.dev`.

### 3. Twitch app

In the [Twitch developer console](https://dev.twitch.tv/console/apps), register an application. This needs two-factor authentication on your Twitch account.

- **Name:** what people see when they log in. Twitch doesn't allow "Twitch" in it.
- **OAuth Redirect URL:** the Worker's address followed by `/callback`
- **Client type:** Public

Copy its **Client ID**. In the Worker's settings, add a text variable named `TWITCH_CLIENT_ID` with that value.

### 4. Extension

Set `SERVER` at the top of [`src/sync.js`](../src/sync.js) to the Worker's address, without a slash at the end. While it is empty, the login stays hidden.

## With Wrangler instead

Fill in `database_id` (and your own `TWITCH_CLIENT_ID`) in [`wrangler.toml`](wrangler.toml), then run in this folder:

```bash
npx wrangler d1 execute nf-extension-sync --remote --file schema.sql
```

```bash
npx wrangler deploy
```

This also turns on the limit of 60 requests a minute per address, which the dashboard setup leaves off.
