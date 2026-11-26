/**
 * Muse AI Support Widget - Cloudflare Worker
 *
 * POST /api/chat with JSON body { message, history }
 * Returns JSON { reply, suggestions }.
 *
 * This is a clean stub. It validates input and returns a safe
 * placeholder reply. Wire the real Muse backend at the TODO below.
 * No secret is stored in this file.
 */

// Replace this with your real demo origin before you deploy.
// Example: "https://muse-ai-support-widget.pages.dev"
const ALLOWED_ORIGIN = "https://YOUR-DEMO-ORIGIN";

function corsHeaders(origin) {
  const allowed = origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status,
    headers: Object.assign(
      { "Content-Type": "application/json" },
      corsHeaders(origin)
    ),
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin),
      });
    }

    if (request.method !== "POST" || url.pathname !== "/api/chat") {
      return jsonResponse({ error: "Not found. Use POST /api/chat." }, 404, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch (err) {
      return jsonResponse({ error: "Body must be valid JSON." }, 400, origin);
    }

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) {
      return jsonResponse({ error: "message is required and must be a non-empty string." }, 400, origin);
    }
    if (message.length > 2000) {
      return jsonResponse({ error: "message must be 2000 characters or fewer." }, 400, origin);
    }

    const history = Array.isArray(body.history) ? body.history.slice(-20) : [];
    for (const item of history) {
      if (!item || typeof item.role !== "string" || typeof item.text !== "string") {
        return jsonResponse({ error: "history items must have string role and text." }, 400, origin);
      }
    }

    // TODO: Call the live Muse backend here.
    // Send { message, history } to your Muse backend, await its reply,
    // and return { reply: backendReply, suggestions: [...] }.
    // Do not put any API key in this file. Use a Worker secret instead.
    const reply =
      "Thanks for your message. The live Muse backend is not wired up yet, " +
      "so this is the worker stub reply. Connect the backend at the TODO in worker.js to get live answers.";

    return jsonResponse(
      {
        reply: reply,
        suggestions: ["Getting started", "Install the widget", "Customize colors"],
      },
      200,
      origin
    );
  },
};
