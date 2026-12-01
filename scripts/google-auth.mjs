// One-off helper to obtain a Google refresh token with READ-ONLY scopes.
// Usage: GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... node scripts/google-auth.mjs
// Create an OAuth client of type "Desktop app" in Google Cloud Console first.
import http from "node:http";
import { randomBytes } from "node:crypto";

const id = process.env.GOOGLE_CLIENT_ID;
const secret = process.env.GOOGLE_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.");
  process.exit(1);
}
const scopes = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly",
  "https://www.googleapis.com/auth/gmail.metadata",
]; // pass --no-gmail to skip the email scope
const useScopes = process.argv.includes("--no-gmail") ? scopes.slice(0, 2) : scopes;
const state = randomBytes(16).toString("hex");
const port = 53682;
const redirect = `http://127.0.0.1:${port}/callback`;

const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
url.search = new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: "code", access_type: "offline", prompt: "consent", scope: useScopes.join(" "), state }).toString();
console.log("Open this URL in your browser and approve read-only access:\n\n" + url + "\n");

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, redirect);
  if (u.pathname !== "/callback") return res.end();
  if (u.searchParams.get("state") !== state) { res.end("State mismatch."); return; }
  const code = u.searchParams.get("code");
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }),
  });
  const body = await tokenRes.json();
  res.end("You can close this tab.");
  server.close();
  if (!body.refresh_token) { console.error("No refresh token returned:", body.error ?? body); process.exit(1); }
  console.log("Add this to your server environment (never commit it):\n\nGOOGLE_REFRESH_TOKEN=" + body.refresh_token);
});
server.listen(port, "127.0.0.1");
