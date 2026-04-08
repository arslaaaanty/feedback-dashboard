export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/feedback') {
      const { results } = await env.DB.prepare('SELECT * FROM feedback ORDER BY created_at DESC').all();
      return Response.json(results);
    }

    if (url.pathname === '/api/analyze' && request.method === 'POST') {
      const { content } = await request.json();
      const ai = await env.AI.run('@cf/meta/llama-3-8b-instruct', {
        messages: [
          { role: 'system', content: 'You are a product feedback analyst. Given feedback text, respond with ONLY a JSON object with two fields: "sentiment" (positive/negative/neutral) and "theme" (one word category like bug/documentation/feature-request/ui/pricing/support/general).' },
          { role: 'user', content: content }
        ]
      });
      return Response.json({ result: ai.response });
    }

    const { results } = await env.DB.prepare('SELECT * FROM feedback ORDER BY created_at DESC').all();

    const sentimentCounts = { positive: 0, negative: 0, neutral: 0 };
    const themeCounts = {};
    const sourceCounts = {};

    results.forEach(f => {
      sentimentCounts[f.sentiment] = (sentimentCounts[f.sentiment] || 0) + 1;
      themeCounts[f.theme] = (themeCounts[f.theme] || 0) + 1;
      sourceCounts[f.source] = (sourceCounts[f.source] || 0) + 1;
    });

    const feedbackSummaryInput = results.map(f => `[${f.source}] ${f.content}`).join('\n');
    let aiSummary = '';
    try {
      const ai = await env.AI.run('@cf/meta/llama-3-8b-instruct', {
        messages: [
          { role: 'system', content: 'You are a product manager analyzing customer feedback. Be concise and direct. Respond in 3-4 sentences maximum.' },
          { role: 'user', content: `Here is a batch of product feedback from multiple channels:\n\n${feedbackSummaryInput}\n\nProvide a brief executive summary: what are the top 2-3 themes, what is the most urgent issue, and what is the overall sentiment?` }
        ]
      });
      aiSummary = ai.response;
    } catch(e) {
      aiSummary = 'AI analysis unavailable.';
    }

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Feedback Intelligence Dashboard</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0f1117; color: #e2e8f0; min-height: 100vh; }
  header { background: #1a1d27; border-bottom: 1px solid #2d3148; padding: 20px 32px; display: flex; align-items: center; gap: 12px; }
  header h1 { font-size: 20px; font-weight: 700; color: #fff; }
  header span { background: #f6821f; color: #fff; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 4px; letter-spacing: 0.5px; }
  .container { max-width: 1200px; margin: 0 auto; padding: 32px; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 32px; }
  .stat-card { background: #1a1d27; border: 1px solid #2d3148; border-radius: 12px; padding: 20px; }
  .stat-card .label { font-size: 12px; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }
  .stat-card .value { font-size: 32px; font-weight: 700; }
  .positive { color: #48bb78; }
  .negative { color: #fc8181; }
  .neutral { color: #90cdf4; }
  .total { color: #f6821f; }
  .ai-card { background: #1a1d27; border: 1px solid #f6821f44; border-radius: 12px; padding: 24px; margin-bottom: 32px; }
  .ai-card .ai-header { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
  .ai-card .ai-label { font-size: 11px; font-weight: 700; color: #f6821f; text-transform: uppercase; letter-spacing: 0.5px; background: #f6821f18; padding: 3px 8px; border-radius: 4px; }
  .ai-card .ai-title { font-size: 14px; font-weight: 600; color: #fff; }
  .ai-card p { font-size: 14px; color: #cbd5e0; line-height: 1.7; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 32px; }
  .card { background: #1a1d27; border: 1px solid #2d3148; border-radius: 12px; padding: 24px; }
  .card h2 { font-size: 14px; font-weight: 600; color: #a0aec0; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 16px; }
  .bar-row { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
  .bar-label { font-size: 13px; color: #cbd5e0; width: 140px; flex-shrink: 0; }
  .bar-track { flex: 1; background: #2d3148; border-radius: 4px; height: 8px; }
  .bar-fill { height: 8px; border-radius: 4px; background: #f6821f; }
  .bar-count { font-size: 12px; color: #718096; width: 24px; text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 11px; color: #718096; text-transform: uppercase; letter-spacing: 0.5px; padding: 8px 12px; border-bottom: 1px solid #2d3148; }
  td { padding: 12px; border-bottom: 1px solid #1e2130; font-size: 13px; vertical-align: top; }
  tr:last-child td { border-bottom: none; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600; }
  .badge.positive { background: #1c4532; color: #48bb78; }
  .badge.negative { background: #3b1a1a; color: #fc8181; }
  .badge.neutral { background: #1a2744; color: #90cdf4; }
  .source-badge { background: #2d3148; color: #a0aec0; padding: 2px 8px; border-radius: 4px; font-size: 11px; }
  .full-width { grid-column: 1 / -1; }
</style>
</head>
<body>
<header>
  <h1>⚡ Feedback Intelligence Dashboard</h1>
  <span>CLOUDFLARE WORKERS</span>
</header>
<div class="container">
  <div class="stats">
    <div class="stat-card"><div class="label">Total Feedback</div><div class="value total">${results.length}</div></div>
    <div class="stat-card"><div class="label">Positive</div><div class="value positive">${sentimentCounts.positive}</div></div>
    <div class="stat-card"><div class="label">Negative</div><div class="value negative">${sentimentCounts.negative}</div></div>
    <div class="stat-card"><div class="label">Neutral</div><div class="value neutral">${sentimentCounts.neutral}</div></div>
  </div>

  <div class="ai-card">
    <div class="ai-header">
      <span class="ai-label">⚙ Workers AI — Llama 3</span>
      <span class="ai-title">AI Executive Summary</span>
    </div>
    <p>${aiSummary}</p>
  </div>

  <div class="grid">
    <div class="card">
      <h2>By Theme</h2>
      ${Object.entries(themeCounts).sort((a,b) => b[1]-a[1]).map(([theme, count]) => `
        <div class="bar-row">
          <div class="bar-label">${theme}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${(count/results.length)*100}%"></div></div>
          <div class="bar-count">${count}</div>
        </div>`).join('')}
    </div>
    <div class="card">
      <h2>By Source</h2>
      ${Object.entries(sourceCounts).sort((a,b) => b[1]-a[1]).map(([source, count]) => `
        <div class="bar-row">
          <div class="bar-label">${source}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${(count/results.length)*100}%"></div></div>
          <div class="bar-count">${count}</div>
        </div>`).join('')}
    </div>
    <div class="card full-width">
      <h2>All Feedback Entries</h2>
      <table>
        <thead><tr><th>Source</th><th>Feedback</th><th>Theme</th><th>Sentiment</th></tr></thead>
        <tbody>
          ${results.map(f => `
            <tr>
              <td><span class="source-badge">${f.source}</span></td>
              <td>${f.content}</td>
              <td>${f.theme}</td>
              <td><span class="badge ${f.sentiment}">${f.sentiment}</span></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</div>
</body>
</html>`;

    return new Response(html, { headers: { 'Content-Type': 'text/html' } });
  }
};
