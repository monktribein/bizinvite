// Shows why a WhatsApp number is not connected, and registers it on the Cloud API.
//   node scripts/whatsapp-register.mjs <PHONE_NUMBER_ID>             (status only, changes nothing)
//   node scripts/whatsapp-register.mjs <PHONE_NUMBER_ID> --register  (asks for the PIN)
import readline from "node:readline";

try {
  process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
  // Variables may already be set in the shell.
}

const [id, flag] = process.argv.slice(2);
const token = process.env.WHATSAPP_ACCESS_TOKEN;
if (!/^\d+$/.test(id ?? "") || !token) {
  console.error("Usage: node scripts/whatsapp-register.mjs <PHONE_NUMBER_ID> [--register]  (needs WHATSAPP_ACCESS_TOKEN)");
  process.exit(1);
}
const base = `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || "v21.0"}`;

async function graph(path, body) {
  const res = await fetch(`${base}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body && JSON.stringify(body),
  });
  return res.json();
}

/** Typed characters are not echoed, so the PIN stays out of the terminal and shell history. */
function askHidden(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
    rl._writeToOutput = () => {};
  });
}

const status = () =>
  graph(`${id}?fields=display_phone_number,verified_name,status,platform_type,code_verification_status,name_status,health_status`);

console.log("Current status:", JSON.stringify(await status(), null, 2));

if (flag === "--register") {
  const pin = await askHidden("6-digit two-step verification PIN: ");
  if (!/^\d{6}$/.test(pin)) {
    console.error("The PIN must be exactly 6 digits. Nothing was sent.");
    process.exit(1);
  }
  console.log("Register:", JSON.stringify(await graph(`${id}/register`, { messaging_product: "whatsapp", pin }), null, 2));
  console.log("Status now:", JSON.stringify(await status(), null, 2));
}
