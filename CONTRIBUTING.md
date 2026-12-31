# Contributing

Fork the repository, make a branch and run `npm ci` followed by `npm test` on Node.js 24. Add a regression test for the behavior you changed. Use synthetic fixtures or freely redistributable media. Open a pull request describing the change, the devices tested and anything still unverified.

| Area | Start here |
| --- | --- |
| Add-on, access checks and downloads | server.mjs |
| Metadata, source ranking and episode matching | search.mjs, series-test.mjs |
| Scheduling, disk space and cleanup | store.mjs, load-test.mjs |
| HTTP ranges and local two-peer tests | media.mjs, test.mjs |
| Mobile interface and Android companion | phone.html, phone/ |
| Optional Archive adapter and supervision | film.cjs, run.cjs, Install.ps1 |

For a bug report, include OS, Node and Stremio versions, reproduction steps, expected behavior and the actual status code. For TV issues, say whether the private network works on that TV. For offline playback, specify the file container, device and whether a local player opens it.

Never post private manifest links, keys, torrents, viewing history or unredacted logs. Check staged files with `git diff --cached`. Report sensitive issues privately to the maintainer rather than posting details in a public issue.
