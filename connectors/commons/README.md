# Havens Commons

[Connector directory](../../) · [Guides](https://sites.google.com/view/havens-commons) · [Setup help](https://sites.google.com/view/havens-commons/connect-your-ai)

Readers can use the existing address at https://commons.travishavens.com/mcp. This folder is the new connector source. The previous release continues to serve that address until a separate deployment.

## What a reader can do

| Tool | Input | Result |
| --- | --- | --- |
| list_guides | None | Every listed guide with its section and public links |
| search_guides | query, up to 150 characters | Up to five matches with excerpts, usage and a note when coverage is incomplete |
| get_guide | id_or_title, up to 200 characters | One guide and its citation links. Use its ID if the title is ambiguous. |

Tools use stateless MCP over HTTP. Each result contains JSON in a text block. Only the public [Start here index](https://docs.google.com/document/d/1ryzBYccVRNMHbjslclMareXbgxqnRlxumoYIG7as9f4/edit) can supply guide IDs. The reader requires matching document and plain-text links in one entry. It loads public HTML exports directly with no credentials or redirects. Questions are processed in memory. The connector never writes to the guides or logs questions. The AI app and hosting provider have their own privacy policies.

A cold search reads up to four exports at a time. A missed document gets a retry when capacity allows. Other matches survive a failed export. The cache contains public guide data for up to an hour. A refreshed catalog invalidates mismatched groups. The operation budget counts export requests and cache operations. A valid whole number from 46 to 900 sets that budget. Other values fall back to 46.

## Check a local build

Use Node.js 22.12 or later from the repository root. Install the locked packages and run the offline tests and deployment preview.

```sh
npm ci --ignore-scripts
npm run check:directory
npm test
npm run check:commons
```

For a live catalog check, start the local Worker with `npm run dev --workspace havens-commons-mcp`. In another terminal run `node connectors/commons/scripts/check-local.mjs`. This contacts the public catalog through the local Worker. It prints only counts. The test expects the voice scams guide to be available.

## Deployment boundary

The [configuration](wrangler.jsonc) is for local testing and has no public route. Confirm the hosting limits, sharing settings for the source documents and access before a separate release. For urgent withdrawals, remove the entry from the public index and invalidate the public cache, including cached catalog and group entries. The automated checks have no deployment credentials or publishing step. The website and its separate question service are outside this release.

[MIT license](../../LICENSE)
