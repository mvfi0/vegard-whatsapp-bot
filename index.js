require("dotenv").config();
const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const { chat, clearHistory, historyCount } = require("./services/ollama");
const { webSearch } = require("./services/search");

const ALLOWED_NUMBERS = new Set(
    (process.env.ALLOWED_NUMBERS || "").split(",").map(n => n.trim()).filter(Boolean)
);
const ALLOWED_GROUPS = new Set(
    (process.env.ALLOWED_GROUPS || "").split(",").map(n => n.trim()).filter(Boolean)
);
const GROUP_TRIGGER = (process.env.GROUP_TRIGGER || "!v").toLowerCase();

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

    const isGroup = msg.from.endsWith("@g.us");
    const chatId = msg.from;
    const senderId = msg.author ? msg.author.replace("@c.us", "") : msg.from.replace("@c.us", "");
    let body = msg.body.trim();

    // ── DMs: check allowed numbers ────────────────────────────────────────────
    if (!isGroup) {
        if (ALLOWED_NUMBERS.size && !ALLOWED_NUMBERS.has(senderId)) return;
    }

    // ── Groups: check whitelist + keyword trigger ─────────────────────────────
    if (isGroup) {
        if (ALLOWED_GROUPS.size && !ALLOWED_GROUPS.has(chatId)) return;
        if (!body.toLowerCase().startsWith(GROUP_TRIGGER)) return;
        body = body.slice(GROUP_TRIGGER.length).trim();
        if (!body) return;
    }

    // ── !listgroups — helper to find group IDs ────────────────────────────────
    if (body === "!listgroups") {
        const chats = await client.getChats();
        const groups = chats.filter(c => c.isGroup);
        if (!groups.length) return msg.reply("No groups found.");
        const list = groups.map(g => `*${g.name}*\n${g.id._serialized}`).join("\n\n");
        return msg.reply(`Your groups:\n\n${list}`);
    }

    // ── !clear ────────────────────────────────────────────────────────────────
    if (body === "!clear") {
        clearHistory(chatId);
        return msg.reply("History cleared.");
    }

    // ── !history ──────────────────────────────────────────────────────────────
    if (body === "!history") {
        return msg.reply(`*${historyCount(chatId)}* message(s) in history.`);
    }

    // ── !search ───────────────────────────────────────────────────────────────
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
