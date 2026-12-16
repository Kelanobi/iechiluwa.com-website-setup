# Deployment and handover

## Work completed as of 15 December 2026

1. Kelvin registered `iechiluwa.com` through Spaceship and bought Hostinger Single web hosting. Spaceship handles registration and renewal. Hostinger runs the site.
2. Kelvin created an Express Node.js app on a temporary `hostingersite.com` address. The first archive produced a startup error because Hostinger’s launcher used CommonJS. The revised `server.js` entry point loads the application asynchronously. Kelvin uploaded and successfully deployed the startup fix.
3. Kelvin created and assigned a Hostinger MySQL database, entered its connection settings in hPanel and set the temporary HTTPS address as `PUBLIC_ORIGIN`. The hosted CMS is independent of the earlier laptop-only editor.
4. The original CMS content was imported. Kelvin created and tested the first editor password using a one-time invitation.
5. Kelvin redeployed the hardened build. The **Discuss a project** button was squared off and spaced farther below the Consultancy introduction, and Kelvin verified the result on the temporary site. The dependency lock pins `css-what` to `8.1.0` to address the advisories shown by Hostinger. The clean local production dependency scan reported zero known findings at the time. Local tests covered uploads, publishing, sign-in and data persistence after restart.
6. Hostinger attached `iechiluwa.com` to the existing app. Kelvin replaced the two Spaceship nameservers with `orbit.dns-parking.com` and `horizon.dns-parking.com`, then confirmed the change in hPanel. The .com registry showed the new nameservers. At the last check, the public HTTPS address was still pending.

The exact ZIP already deployed on Hostinger predates this repository. This checkout excludes the old migration snapshot and ships with a phone-redacted fallback CV. Its importer also skips opening a migration file when the database has already been seeded or edited.

## Finish the domain connection

1. Let Hostinger’s background check finish. Under **Websites → Manage site**, confirm the domain shows as connected. Under **Security → SSL**, check that the certificate is active. Hostinger says connection can take up to 24 hours. If it is still pending after that window, ask Hostinger support to confirm the domain is assigned to the Node.js app and the Hostinger nameservers serve the website’s address records. [Hostinger’s domain connection guide](https://www.hostinger.com/support/how-to-connect-a-custom-domain-to-a-node-js-application/)
2. Open **Environment variables** for the existing app. Set `PUBLIC_ORIGIN` to `https://iechiluwa.com` and apply the change or redeploy when prompted. Retain the current database settings. The app checks requests against its configured hostname. If you also want `www.iechiluwa.com`, configure and verify a redirect to the main address. [Hostinger’s redeployment guide](https://www.hostinger.com/support/how-to-redeploy-a-node-js-application/)
3. In a fresh browser window, check the [homepage](https://iechiluwa.com/), the [Consultancy page](https://iechiluwa.com/consultancy.html) and the CV on **Contact**. Sign in at the [permanent editor address](https://iechiluwa.com/editor/sign-in). Save and preview a reversible edit, then restore the text. Check that the draft preview requires sign-in.
4. Review **Security → Vulnerabilities** for the active build. Review any saved test drafts before handing over the account. **Discard unpublished changes** clears every saved draft.

## Make the site discoverable

- In Google Search Console, verify the `iechiluwa.com` Domain property using the TXT record in Hostinger DNS. Keep that record in place. Use **URL inspection** to check the homepage or About page. [Google’s verification guide](https://support.google.com/webmasters/answer/9008080)
- Once the search visibility update is deployed, submit [https://iechiluwa.com/sitemap.xml](https://iechiluwa.com/sitemap.xml) in Google Search Console under **Sitemaps** and in Bing Webmaster Tools. The sitemap includes the public pages and published articles. Drafts, sample articles and editor pages are omitted. The public pages are open to search crawlers. [Google’s sitemap guide](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

## Give Prof. Chiluwa access

- Deploy the two-account release to the existing app and database. Kelvin’s existing password is the **Administrator** password. Sessions from the previous single-account release will require a fresh sign-in. Existing pages, drafts and uploads use the same database records.
- Once the permanent sign-in page works, choose **Administrator** and sign in. Open **Overview → Manage editor access → Create invitation** and privately share the generated link with Prof. Chiluwa. It expires after 48 hours and works once. He chooses his own password, then selects **Editor** for future sign-ins.
- If he forgets his password, use **Create password reset link** in the same screen. His earlier sessions are signed out when he sets a new password. **Remove editor access** revokes his password, sessions and any pending link. Neither action changes Kelvin’s password.
- Include the [regular sign-in link](https://iechiluwa.com/editor/sign-in) and the [editor guide](EDITOR-GUIDE.md). Walk through one real edit using **Save draft → Preview draft → Publish**.
- Routine content changes belong in the editor. Layout changes and editor features go through this source repository.

## Hosting settings

| Setting | Value or source |
| --- | --- |
| `PUBLIC_ORIGIN` | Exact active HTTPS site address, with no path |
| `DB_HOST`, `DB_PORT` | Existing database connection settings. The initial setup used `127.0.0.1` and `3306`. |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Existing Hostinger MySQL connection details. Keep them in hPanel. |
| `IMPORT_LOCAL_CONTENT` | Leave unset for a clean source deployment. Set to `yes` to import an approved private snapshot into a fresh database, then remove it. The snapshot is supplied privately as `initial-content.json` at the package root. |
| `EDITOR_INVITE_TOKEN` | Random private token used once for Administrator setup or recovery. The Editor invitation is created inside the app. |
| `PORT` | Assigned by Hostinger |

## Maintain and recover the site

- Before a major change, export a full MySQL backup privately and keep the last working deployment. The database contains live edits, drafts, uploaded files and editor access data. **Download published website** in the editor exports public pages only.
- The profile update applies the approved Qualifications and Recognition text and removes the Articles link from the homepage. On first startup it also updates any saved copies of those two pages in MySQL, including drafts, so older copies do not override the approved changes. The Articles page remains available from the other public pages and in the editor.
- Redeploy source changes to the existing app with its existing database. Following a release, check the public pages, editor and CV. Test the first visit after the restart. The startup update lets requests wait up to eight seconds for the app to become ready. If a 503 persists, check the Hostinger **Runtime logs** for a startup or database error.
- An application rollback changes the deployed code version. Database content has its own backup and restore process. Keep the current two-account release as a recovery point so both accounts remain available.
- Keep database exports, credentials, original migration snapshots and invitation links outside this public repository. In a new installation, replace the fallback CV with the approved file through the editor.
