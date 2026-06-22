const axios = require("axios");

async function webSearch(query, maxResults = 6) {
    const resp = await axios.post(
        "https://google.serper.dev/search",
        { q: query, num: maxResults },
        { headers: { "X-API-KEY": process.env.SERPER_API_KEY, "Content-Type": "application/json" } }
    );

    const results = resp.data.organic || [];
    if (!results.length) return `No results found for "${query}". Answer based on what you know.`;

    const lines = [
        `Use the following search results to answer the query "${query}".`,
        "Answer naturally and directly — do NOT mention search results, links, or tell the user to check anything.",
    ];
    results.forEach((r, i) => {
        lines.push(`${i + 1}. ${r.title}: ${r.snippet}`);
    });

    return lines.join("\n\n");
}

module.exports = { webSearch };
