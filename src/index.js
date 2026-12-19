const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization"
};

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: corsHeaders
  });
}

function getId() {
  return crypto.randomUUID();
}

async function hash(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
}

async function logAction(env, action, details = "") {
  await env.DB.prepare(`
    INSERT INTO activity_logs
    (id, admin_email, action, details)
    VALUES (?, ?, ?, ?)
  `).bind(
    getId(),
    env.ADMIN_EMAIL,
    action,
    details
  ).run();
}

async function authenticate(request, env) {
  const auth = request.headers.get("Authorization");

  if (!auth || !auth.startsWith("Bearer ")) {
    return false;
  }

  const token = auth.slice(7);

  if (!token) return false;

  const tokenHash = await hash(token);

  const session = await env.DB.prepare(`
    SELECT id, expires_at
    FROM admin_sessions
    WHERE token_hash = ?
  `).bind(tokenHash).first();

  if (!session) return false;

  if (Date.parse(session.expires_at) <= Date.now()) {
    await env.DB.prepare(`
      DELETE FROM admin_sessions WHERE id = ?
    `).bind(session.id).run();

    return false;
  }

  return true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (request.method === "OPTIONS") {
        return new Response(null, { headers: corsHeaders });
      }

      if (!env.DB) {
        return json({ error: "Database binding DB is missing" }, 500);
      }

      // HEALTH CHECK
      if (path === "/api/health") {
        return json({
          ok: true,
          app: "IRSAAL PRO",
          status: "running"
        });
      }

      // PUBLIC CONFIG
      if (path === "/api/config") {
        return json({
          appName: "IRSAAL PRO",
          provider: "WhatsApp Business Platform",
          messagingEnabled: false
        });
      }

      // ADMIN LOGIN
      if (path === "/api/admin/login" && request.method === "POST") {
        if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
          return json({ error: "Admin secrets are not configured" }, 500);
        }

        let body;

        try {
          body = await request.json();
        } catch {
          return json({ error: "Invalid JSON" }, 400);
        }

        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");

        const correctEmail = env.ADMIN_EMAIL.trim().toLowerCase();

        if (
          email.length > 254 ||
          password.length > 1024 ||
          !email ||
          !password
        ) {
          return json({ error: "Invalid credentials" }, 401);
        }

        const suppliedHash = await hash(password);
        const correctHash = await hash(env.ADMIN_PASSWORD);

        if (
          email !== correctEmail ||
          suppliedHash !== correctHash
        ) {
          return json({ error: "Invalid email or password" }, 401);
        }

        const token = randomToken();
        const tokenHash = await hash(token);
        const expires = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

        await env.DB.prepare(`
          INSERT INTO admin_sessions
          (id, token_hash, expires_at)
          VALUES (?, ?, ?)
        `).bind(
          getId(),
          tokenHash,
          expires
        ).run();

        await logAction(env, "ADMIN_LOGIN", "Super Admin logged in");

        return json({
          success: true,
          token,
          expiresAt: expires,
          admin: {
            email: correctEmail,
            role: "super_admin"
          }
        });
      }

      // ADMIN AUTHENTICATION
      const protectedRoute = path.startsWith("/api/admin/") &&
        path !== "/api/admin/login";

      if (protectedRoute) {
        const authorized = await authenticate(request, env);

        if (!authorized) {
          return json({ error: "Unauthorized. Please login again." }, 401);
        }
      }

      // ADMIN PROFILE
      if (path === "/api/admin/me" && request.method === "GET") {
        return json({
          success: true,
          email: env.ADMIN_EMAIL,
          role: "super_admin"
        });
      }

      // ADMIN LOGOUT
      if (path === "/api/admin/logout" && request.method === "POST") {
        const token = (request.headers.get("Authorization") || "")
          .replace(/^Bearer /, "");

        if (token) {
          const tokenHash = await hash(token);

          await env.DB.prepare(`
            DELETE FROM admin_sessions WHERE token_hash = ?
          `).bind(tokenHash).run();
        }

        await logAction(env, "ADMIN_LOGOUT");

        return json({ success: true, message: "Logged out successfully" });
      }

      // DASHBOARD STATISTICS
      if (path === "/api/admin/dashboard" && request.method === "GET") {
        const businesses = await env.DB.prepare(`
          SELECT COUNT(*) AS total FROM businesses
        `).first();

        const activeBusinesses = await env.DB.prepare(`
          SELECT COUNT(*) AS total FROM businesses
          WHERE status = 'active'
        `).first();

        const subscriptions = await env.DB.prepare(`
          SELECT COUNT(*) AS total FROM subscriptions
          WHERE status = 'active'
          AND end_date > datetime('now')
        `).first();

        const revenue = await env.DB.prepare(`
          SELECT COALESCE(SUM(amount), 0) AS total
          FROM payments
          WHERE payment_status = 'success'
        `).first();

        const pendingPayments = await env.DB.prepare(`
          SELECT COUNT(*) AS total
          FROM payments
          WHERE payment_status = 'pending'
        `).first();

        return json({
          success: true,
          statistics: {
            totalBusinesses: businesses.total,
            activeBusinesses: activeBusinesses.total,
            activeSubscriptions: subscriptions.total,
            totalRevenue: revenue.total,
            pendingPayments: pendingPayments.total
          }
        });
      }

      // BUSINESS LIST
      if (path === "/api/admin/businesses" && request.method === "GET") {
        const result = await env.DB.prepare(`
          SELECT id, business_name, owner_email, status, created_at
          FROM businesses
          ORDER BY created_at DESC
          LIMIT 200
        `).all();

        return json({
          success: true,
          businesses: result.results
        });
      }

      // UPDATE BUSINESS STATUS
      const businessMatch = path.match(
        /^\/api\/admin\/businesses\/([^/]+)$/
      );

      if (businessMatch && request.method === "PATCH") {
        const businessId = decodeURIComponent(businessMatch[1]);

        let body;

        try {
          body = await request.json();
        } catch {
          return json({ error: "Invalid JSON" }, 400);
        }

        const status = String(body.status || "");

        if (!["active", "pending", "suspended"].includes(status)) {
          return json({ error: "Invalid business status" }, 400);
        }

        const result = await env.DB.prepare(`
          UPDATE businesses
          SET status = ?
          WHERE id = ?
        `).bind(status, businessId).run();

        if (!result.meta.changes) {
          return json({ error: "Business not found" }, 404);
        }

        await logAction(
          env,
          "BUSINESS_STATUS_UPDATED",
          `${businessId}: ${status}`
        );

        return json({
          success: true,
          message: "Business status updated"
        });
      }

      // SUBSCRIPTION LIST
      if (path === "/api/admin/subscriptions" && request.method === "GET") {
        const result = await env.DB.prepare(`
          SELECT s.*, b.business_name, p.plan_name
          FROM subscriptions s
          LEFT JOIN businesses b ON b.id = s.business_id
          LEFT JOIN plans p ON p.id = s.plan_id
          ORDER BY s.created_at DESC
          LIMIT 200
        `).all();

        return json({
          success: true,
          subscriptions: result.results
        });
      }

      // PLANS LIST
      if (path === "/api/admin/plans" && request.method === "GET") {
        const result = await env.DB.prepare(`
          SELECT * FROM plans ORDER BY price ASC
        `).all();

        return json({
          success: true,
          plans: result.results
        });
      }

      // PAYMENT LIST
      if (path === "/api/admin/payments" && request.method === "GET") {
        const result = await env.DB.prepare(`
          SELECT p.*, b.business_name
          FROM payments p
          LEFT JOIN businesses b ON b.id = p.business_id
          ORDER BY p.created_at DESC
          LIMIT 200
        `).all();

        return json({
          success: true,
          payments: result.results
        });
      }

      // ACTIVITY LOGS
      if (path === "/api/admin/logs" && request.method === "GET") {
        const result = await env.DB.prepare(`
          SELECT * FROM activity_logs
          ORDER BY created_at DESC
          LIMIT 100
        `).all();

        return json({
          success: true,
          logs: result.results
        });
      }

      // STATIC WEBSITE
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }

      return json({ error: "API route not found" }, 404);

    } catch (error) {
      console.error("IRSAAL PRO ERROR:", error);

      return json({
        error: "Internal server error"
      }, 500);
    }
  }
};
