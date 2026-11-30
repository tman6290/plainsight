# packages/shared

Code and data that the front ends, the API and the AI service share.

- `data/categories.json`: incident categories and the severity scale. One source for TypeScript and Python. Bunmi owns the content.
- `data/languages.json`: the five language codes.
- From prompt 01: `APP_NAME`, zod schemas, `canonicalJson` (RFC 8785), `sha256Hex`, a UUIDv7 generator.
- From prompt 04: signing and verification helpers used by phone and server.

A change to a schema or to the canonical form affects signatures and the audit log. Ask Tofa first.
