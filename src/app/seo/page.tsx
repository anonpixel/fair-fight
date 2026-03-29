"use client";

import { useState, useRef } from "react";

export default function SeoPage() {
  const [url, setUrl] = useState("");
  const [output, setOutput] = useState("");
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function analyze() {
    if (!url.trim()) return;

    setOutput("");
    setLoading(true);
    abortRef.current = new AbortController();

    try {
      const res = await fetch("/api/seo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
        signal: abortRef.current.signal,
      });

      if (!res.ok || !res.body) {
        setOutput("Request failed.");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
        setOutput(text);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setOutput("Error: " + (err instanceof Error ? err.message : String(err)));
      }
    } finally {
      setLoading(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
    setLoading(false);
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl font-bold mb-2">SEO Agent</h1>
        <p className="text-slate-400 mb-8">
          Enter a URL to get a full SEO analysis powered by Claude.
        </p>

        <div className="flex gap-3 mb-8">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !loading && analyze()}
            placeholder="https://example.com"
            className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-4 py-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
          {loading ? (
            <button
              onClick={stop}
              className="px-6 py-3 bg-red-600 hover:bg-red-700 rounded-lg font-semibold transition-colors"
            >
              Stop
            </button>
          ) : (
            <button
              onClick={analyze}
              disabled={!url.trim()}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-semibold transition-colors"
            >
              Analyze
            </button>
          )}
        </div>

        {loading && !output && (
          <div className="flex items-center gap-3 text-slate-400">
            <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
            <span>Fetching and analyzing page…</span>
          </div>
        )}

        {output && (
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-6">
            <pre className="whitespace-pre-wrap font-mono text-sm text-slate-200 leading-relaxed">
              {output}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
