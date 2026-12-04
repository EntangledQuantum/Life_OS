/**
 * The version every client is told, over either transport.
 *
 * Its own module because both `server.ts` and `retired.ts` need it, and
 * `retired.ts` must not import the server to get it — the retirement messages
 * name this version, and a cycle through the server module to read a string
 * would be the kind of import that breaks at load time rather than at build.
 *
 * 0.7.0 to 1.0.0 is the whole integer because this release is an actual break:
 * fifty-six tool names stopped existing. Ordinary changes move the minor.
 */
export const MCP_SERVER_VERSION = "1.0.0";
