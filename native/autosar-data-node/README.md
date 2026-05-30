# autosar-data-node

N-API wrapper around the Rust `autosar-data` crate for the VS Code extension.

## Build

```sh
npm install
npm run build:native
```

The TypeScript extension loads the native addon opportunistically. If the addon
is not present, it falls back to the JavaScript XML parser.

## Exported API

- `checkArxmlBuffer(content: string): boolean`
- `parseArxml(content: string, filename: string, strict?: boolean): string`

`parseArxml` returns a JSON string so the ABI boundary stays simple and stable.
