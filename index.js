require("dotenv").config();
const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const { chat, clearHistory, historyCount } = require("./services/ollama");
const { webSearch } = require("./services/search");

const ALLOWED = new Set(
    (process.env.ALLOWED_NUMBERS || "").split(",").map(n => n.trim()).filter(Boolean)
);

const cooldowns = new Map();
const searchCooldowns = new Map();

function isRateLimited(map, userId, cooldownMs) {
    const last = map.get(userId) || 0;
    const remaining = cooldownMs - (Date.now() - last);
    if (remaining > 0) return (remaining / 1000).toFixed(1);
    map.set(userId, Date.now());
    return null;
}

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: { args: ["--no-sandbox", "--disable-setuid-sandbox"] },
});

client.on("qr", qr => {
    console.log("Scan the QR code below to log in:");
    qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
    console.log("V.E.G.A.R.D. WhatsApp bot is ready.");
});

client.on("message", async msg => {
    if (msg.from === "status@broadcast") return;

    const senderId = msg.from.replace("@c.us", "").replace("@g.us", "");
    const chatId = msg.from;
    const body = msg.body.trim();

    if (ALLOWED.size && !ALLOWED.has(senderId)) return;

    // ── Commands ──────────────────────────────────────────────────────────────
    if (body === "!clear") {
        clearHistory(chatId);
        return msg.reply("History cleared.");
    }

    if (body === "!history") {
        return msg.reply(`*${historyCount(chatId)}* message(s) in history.`);
    }

    if (body.startsWith("!search ")) {
        const query = body.slice(8).trim();
        if (!query) return msg.reply("Usage: !search <query>");

        const wait = isRateLimited(searchCooldowns, senderId, 15000);
        if (wait) return msg.reply(`Slow down — wait ${wait}s before searching again.`);

        await msg.react("🔍");
        try {
            const context = await webSearch(query);
            const reply = await chat(chatId, query, context);
            return msg.reply(reply);
        } catch (err) {
            return msg.reply(`Search failed: ${err.message}`);
        }
    }

    // ── Regular chat ──────────────────────────────────────────────────────────
    const wait = isRateLimited(cooldowns, senderId, 3000);
    if (wait) return msg.reply(`Slow down — wait ${wait}s.`);

    await msg.react("⏳");
    try {
        const reply = await chat(chatId, body);
        await msg.react("✅");
        return msg.reply(reply);
    } catch (err) {
        await msg.react("❌");
        return msg.reply(`V.E.G.A.R.D. is down: ${err.message}`);
    }
});

client.initialize();
