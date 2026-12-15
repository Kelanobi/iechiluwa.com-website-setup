# Professor Innocent Chiluwa’s website

Public academic site and password-protected editor for [iechiluwa.com](https://iechiluwa.com/). The [editor sign-in](https://iechiluwa.com/editor/sign-in) uses the main domain once the connection and HTTPS are active.

The editor has separate Administrator and Editor accounts. Both can edit and publish content. Only the Administrator can invite, reset or remove the Editor.

| File or folder | Purpose |
| --- | --- |
| `site/` | Public pages, scripts, images, publication artwork and media kit |
| `editor/` | Website editor interface |
| `server.js` | Hostinger Node.js entry point |
| `app.mjs`, `content.mjs`, `store.mjs` | Server routes, editing rules and storage |
| `import-content.mjs` | Optional one-time import of a private migration snapshot |
| `package-lock.json` | Locked production dependencies |
| [Deployment and handover guide](DEPLOYMENT.md) | Setup history, launch steps, backups and future releases |
| [Editor guide](EDITOR-GUIDE.md) | First sign-in and routine edits |

## Run locally

Use Node.js 22 and npm. Run `npm ci`, then `npm start`. Open [the local editor](http://127.0.0.1:8780/editor/) and set a local editor password. The local copy stores content under `.data/` by default. The hosted editor uses the production MySQL database.

## Build an upload ZIP

From a committed checkout, run:

```sh
git archive --format=zip -o iechiluwa-hostinger.zip HEAD
```

Upload it to the existing Hostinger app using **Deployments → Redeploy → Upload new files**. Use **Express**, **Node.js 22.x**, **npm**, root directory `./`, entry file `server.js` and **None** for the build command.

The repository includes a fallback CV with the phone number removed. The hosted CMS stores the published CV, drafts and uploads in MySQL. Credentials, database backups and the original migration snapshot are kept outside Git.
