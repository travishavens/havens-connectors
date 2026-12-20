# Havens Connectors

Connect a public collection of guides to an AI app that supports custom MCP connectors.

## Havens Commons

Ask your AI app to find a practical guide, walk you through the steps and show you the original.

**Read only** · No Commons sign-in · [Browse the guides](https://sites.google.com/view/havens-commons)

1. Add a custom MCP connector named **Havens Commons**. Paste the address below.
2. Ask your app “Find the Havens Commons guide to AI voice scams. What should my family agree on before a suspicious call?”

~~~text
https://commons.travishavens.com/mcp
~~~

[Get setup help](https://sites.google.com/view/havens-commons/connect-your-ai) · [Read the family guide](https://docs.google.com/document/d/1SyJmbzEmS7xH47ms7-OseAGZNaUQiKY26MMd1YCsP3s/edit) · [Connector source](connectors/commons/)

## Privacy

Your app may send search terms and guide requests to the connector. Leave out personal details. Your AI app’s privacy policy also applies.

## About the directory

Save [index.html](index.html) and open it in a browser to use the directory offline. Opening guides and using a connector require internet access.

[The catalog](catalog.json) supplies both this page and the offline directory. To update them, edit the catalog and run `node scripts/directory.mjs` with Node.js 22.12 or later. Run `node scripts/directory.mjs --check` to check for differences and `node --test test/directory.test.mjs` to test the directory.

The code uses the [MIT license](LICENSE).
