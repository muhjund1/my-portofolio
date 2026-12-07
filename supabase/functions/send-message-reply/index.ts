import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method tidak diizinkan." }, 405);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization) {
    return jsonResponse({ error: "Login admin diperlukan." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const gmailClientId = Deno.env.get("GMAIL_CLIENT_ID");
  const gmailClientSecret = Deno.env.get("GMAIL_CLIENT_SECRET");
  const gmailRefreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  const gmailSenderEmail = Deno.env.get("GMAIL_SENDER_EMAIL");
  const gmailSenderName = Deno.env.get("GMAIL_SENDER_NAME") || "Muhammad Jundi";
  if (!supabaseUrl || !anonKey || !gmailClientId || !gmailClientSecret || !gmailRefreshToken || !gmailSenderEmail) {
    return jsonResponse({ error: "Konfigurasi server belum lengkap." }, 500);
  }
  if (!isValidEmail(gmailSenderEmail)) {
    return jsonResponse({ error: "Alamat pengirim Gmail tidak valid." }, 500);
  }

  let payload: { messageId?: unknown; reply?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Data permintaan tidak valid." }, 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return jsonResponse({ error: "Data permintaan tidak valid." }, 400);
  }
  const messageId = payload.messageId;
  const reply = typeof payload.reply === "string" ? payload.reply.trim() : "";
  if (typeof messageId !== "number" || !Number.isSafeInteger(messageId) || messageId <= 0 || !reply || reply.length > 5000) {
    return jsonResponse({ error: "ID pesan atau isi balasan tidak valid." }, 400);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) {
    return jsonResponse({ error: "Sesi login tidak valid." }, 401);
  }

  const { data: admin, error: adminError } = await userClient
    .from("admin")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (adminError) {
    return jsonResponse({ error: "Gagal memeriksa akses admin." }, 500);
  }
  if (admin?.role !== "admin") {
    return jsonResponse({ error: "Akses admin diperlukan." }, 403);
  }

  const { data: message, error: messageError } = await userClient
    .from("messages")
    .select("id, name, email, subject")
    .eq("id", messageId)
    .maybeSingle();
  if (messageError) {
    return jsonResponse({ error: "Gagal membaca pesan." }, 500);
  }
  if (!message) {
    return jsonResponse({ error: "Pesan tidak ditemukan." }, 404);
  }
  if (!isValidEmail(message.email)) {
    return jsonResponse({ error: "Alamat email penerima tidak valid." }, 422);
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: gmailClientId,
      client_secret: gmailClientSecret,
      refresh_token: gmailRefreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!tokenResponse.ok) {
    console.error("Gmail OAuth token request failed:", tokenResponse.status);
    return jsonResponse({ error: "Gagal mengautentikasi ke Gmail. Periksa OAuth client dan refresh token." }, 502);
  }
  const tokenPayload = await tokenResponse.json().catch(() => null);
  if (typeof tokenPayload?.access_token !== "string") {
    console.error("Gmail OAuth response did not contain an access token.");
    return jsonResponse({ error: "Gmail tidak memberikan access token yang valid." }, 502);
  }

  const subject = `Re: ${message.subject || "Pesan dari portfolio"}`;
  const body = `Halo ${message.name},\n\n${reply}\n\nSalam,\n${gmailSenderName}`;
  const rawMessage = createRawEmail({
    fromName: gmailSenderName,
    fromEmail: gmailSenderEmail,
    to: message.email,
    replyTo: message.email,
    subject,
    body,
  });
  const emailResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenPayload.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: rawMessage }),
  });
  if (!emailResponse.ok) {
    console.error("Gmail API send request failed:", emailResponse.status);
    return jsonResponse({ error: "Email gagal dikirim. Periksa Gmail API dan izin akun pengirim." }, 502);
  }

  const { error: updateError } = await userClient
    .from("messages")
    .update({ status: "confirmed", reply, replied_at: new Date().toISOString() })
    .eq("id", messageId);
  if (updateError) {
    console.error("Email sent but message status update failed:", updateError);
    return jsonResponse({ error: "Email terkirim, tetapi status pesan gagal diperbarui. Periksa dashboard sebelum mencoba mengirim ulang." }, 500);
  }

  return jsonResponse({ ok: true }, 200);
});

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isValidEmail(value: string) {
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
}

function createRawEmail({
  fromName,
  fromEmail,
  to,
  replyTo,
  subject,
  body,
}: {
  fromName: string;
  fromEmail: string;
  to: string;
  replyTo: string;
  subject: string;
  body: string;
}) {
  const safeSubject = subject.replace(/[\r\n]+/g, " ").trim();
  const safeFromName = fromName.replace(/[\r\n]+/g, " ").trim();
  const mime = [
    `From: ${encodeMimeHeader(safeFromName)} <${fromEmail}>`,
    `To: ${to}`,
    `Reply-To: ${replyTo}`,
    `Subject: ${encodeMimeHeader(safeSubject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(encodeBase64(new TextEncoder().encode(body.replace(/\r?\n/g, "\r\n")))),
  ].join("\r\n");
  return encodeBase64(new TextEncoder().encode(mime))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function encodeMimeHeader(value: string) {
  const chunks: Uint8Array[] = [];
  let chunk: number[] = [];
  for (const character of value) {
    const bytes = new TextEncoder().encode(character);
    if (chunk.length + bytes.length > 42) {
      chunks.push(new Uint8Array(chunk));
      chunk = [];
    }
    chunk.push(...bytes);
  }
  if (chunk.length) chunks.push(new Uint8Array(chunk));
  return chunks.map((bytes) => `=?UTF-8?B?${encodeBase64(bytes)}?=`).join("\r\n ");
}

function encodeBase64(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function wrapBase64(value: string) {
  return value.match(/.{1,76}/g)?.join("\r\n") || "";
}
