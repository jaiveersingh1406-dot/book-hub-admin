# BOOKVERSE Admin

Standalone admin website for the BOOKVERSE store. It is its own Vite app in its own repository, not a route inside the store.

## Run

Start the sync service and the store from the frontend repo (`book-hub`) first:

```bash
npm run sync          # http://127.0.0.1:8787
```

```bash
npm install && npm run dev   # store :5173
```

Then run this admin app:

```bash
npm install
npm run dev           # http://127.0.0.1:5174
```

Login with `admin@bookverse.com` / `admin123`.

Shared data lives in the frontend repo's `data/state.json` and `data/files/`.

## Tabs

Inventory (book CRUD), Pricing, Library files, Orders, Categories, Users, System. Every save, delete and status change writes to the shared state, and the store picks it up instantly.
