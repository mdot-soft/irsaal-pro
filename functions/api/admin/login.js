function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

async function sha256(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

function secureCompare(a, b) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);

  if (x.length !== y.length) return false;

  let result = 0;

  for (let i = 0; i < x.length; i++) {
    result |= x[i] ^ y[i];
  }

  return result === 0;
}

function createToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  if (!env.DB || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    return json({
      error: "Database or admin secrets are not configured"
    }, 500);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (
    !email ||
    !password ||
    email.length > 254 ||
    password.length > 1024
  ) {
    return json({ error: "Invalid email or password" }, 401);
  }

  const correctEmail = env.ADMIN_EMAIL.trim().toLowerCase();

  const suppliedHash = await sha256(password);
  const correctHash = await sha256(env.ADMIN_PASSWORD);

  if (
    email !== correctEmail ||
    !secureCompare(suppliedHash, correctHash)
  ) {
    return json({ error: "Invalid email or password" }, 401);
  }

  const token = createToken();
  const tokenHash = await sha256(token);

  const expiresAt = new Date(
    Date.now() + 12 * 60 * 60 * 1000
  ).toISOString();

  try {
    await env.DB.prepare(`
      INSERT INTO admin_sessions
      (id, token_hash, expires_at)
      VALUES (?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      tokenHash,
      expiresAt
    ).run();

    await env.DB.prepare(`
      INSERT INTO activity_logs
      (id, admin_email, action, details)
      VALUES (?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      correctEmail,
      "ADMIN_LOGIN",
      "Super Admin login successful"
    ).run();

    return json({
      success: true,
      message: "Login successful",
      token,
      expiresAt,
      admin: {
        email: correctEmail,
        role: "super_admin"
      }
    });

  } catch (error) {
    console.error("Admin login error:", error);

    return json({
      error: "Login service temporarily unavailable"
    }, 500);
  }
}
