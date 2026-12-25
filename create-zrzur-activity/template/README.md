# My activity

A game for two in a voice room on [Zrzur](https://zrzur.com). Everybody else in
the room watches, and the next one gets a free seat.

```sh
npm install
npm run dev
```

The test room opens in the browser with two people side by side. It needs no bot
and no account. Save a file, and both see the change.

| File | What is in it |
|---|---|
| `server.mjs` | The rules: who may do what. It runs on your computer or server |
| `page/index.html` | What people see: words in seven languages, look, clicks |
| `page/` | Put pictures and sounds here too. Everybody can read what is in it |

`npm start` runs it for real, behind your own https address, with your bot's id
in `.env`. The way there is in the guide "Activities" of `@zrzur/sdk`.
