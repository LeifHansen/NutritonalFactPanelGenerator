/**
 * Route and cookie names shared by the edge middleware, the server auth layer and the client
 * shell. Keep this file free of imports so every runtime can load it.
 */
export const SESSION_COOKIE = "bls_session";

const PUBLIC_PATHS = ["/login", "/signup"];

/** Pages that render without a session. */
export const isPublicPath = (pathname: string) => PUBLIC_PATHS.includes(pathname);
