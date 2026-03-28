"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Role = "husband" | "wife" | "bot";

interface Message {
  id: string;
  role: Role;
  text: string;
  verdict?: { winner: "husband" | "wife" };
}

interface DbMessage {
  id: string;
  room_id: string;
  role: Role;
  text: string;
  verdict_winner?: "husband" | "wife";
  created_at: string;
}

const ROLE_STYLES: Record<Role, { bubble: string; label: string; align: string }> = {
  husband: {
    bubble: "bg-blue-100 text-blue-900",
    label: "Husband",
    align: "items-start",
  },
  wife: {
    bubble: "bg-rose-100 text-rose-900",
    label: "Wife",
    align: "items-end",
  },
  bot: {
    bubble: "bg-amber-50 text-amber-900 border border-amber-200 italic",
    label: "Dr. Phil",
    align: "items-center",
  },
};

function dbToMessage(row: DbMessage): Message {
  return {
    id: row.id,
    role: row.role,
    text: row.text,
    verdict: row.verdict_winner ? { winner: row.verdict_winner } : undefined,
  };
}

async function callMediator(
  messages: Message[],
  verdict: boolean,
  onChunk: (chunk: string) => void
): Promise<string> {
  const res = await fetch("/api/mediate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: messages.filter((m) => m.role !== "bot"),
      verdict,
    }),
  });

  if (!res.ok || !res.body) return "";

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value);
    full += chunk;
    onChunk(chunk);
  }

  return full;
}

function DrPhilIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} xmlns="http://www.w3.org/2000/svg">
      {/* Bald head */}
      <ellipse cx="16" cy="11" rx="7" ry="8" />
      {/* Ears */}
      <ellipse cx="9" cy="12" rx="1.5" ry="2" />
      <ellipse cx="23" cy="12" rx="1.5" ry="2" />
      {/* Mustache */}
      <path d="M12 19.5 Q14 21.5 16 20 Q18 21.5 20 19.5 Q18 22 16 21 Q14 22 12 19.5Z" className="fill-current" />
      {/* Shoulders */}
      <path d="M7 32 Q7 24 16 24 Q25 24 25 32Z" />
    </svg>
  );
}

function VerdictCard({ text, winner }: { text: string; winner: "husband" | "wife" }) {
  return (
    <div className="flex flex-col items-center gap-3 w-full px-2">
      <div className="flex items-center gap-3 w-full max-w-lg justify-center">
        <span className={`flex-1 text-center py-2 rounded-xl font-bold text-sm ${
          winner === "husband" ? "bg-green-100 text-green-800 border border-green-300" : "bg-red-100 text-red-800 border border-red-300"
        }`}>
          Husband — {winner === "husband" ? "✓ RIGHT" : "✗ WRONG"}
        </span>
        <span className={`flex-1 text-center py-2 rounded-xl font-bold text-sm ${
          winner === "wife" ? "bg-green-100 text-green-800 border border-green-300" : "bg-red-100 text-red-800 border border-red-300"
        }`}>
          Wife — {winner === "wife" ? "✓ RIGHT" : "✗ WRONG"}
        </span>
      </div>
      <div className="max-w-lg w-full px-4 py-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-sm leading-relaxed text-center italic">
        {text}
      </div>
      <span className="flex items-center gap-1.5 text-xs text-slate-400">
        <DrPhilIcon className="w-4 h-4 fill-slate-400" />
        Dr. Phil&apos;s Ruling
      </span>
    </div>
  );
}

function getOrAssignRole(roomId: string, urlRole: string | null): "husband" | "wife" | null {
  const key = `role_${roomId}`;
  const saved = localStorage.getItem(key) as "husband" | "wife" | null;
  if (saved) return saved;
  if (urlRole === "husband" || urlRole === "wife") {
    localStorage.setItem(key, urlRole);
    return urlRole;
  }
  return null;
}

export default function ChatRoom({ roomId }: { roomId: string }) {
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [myRole, setMyRole] = useState<"husband" | "wife" | null>(null);
  const [botTyping, setBotTyping] = useState(false);

  const [copied, setCopied] = useState(false);
  const [newFightState, setNewFightState] = useState<"idle" | "requesting" | "receiving" | "declined">("idle");
  const [sessionEnded, setSessionEnded] = useState(false);
  const [takenRoles, setTakenRoles] = useState<Set<string>>(new Set());
  const [verdictState, setVerdictState] = useState<"idle" | "requesting" | "receiving" | "declined">("idle");
  const [verdictRequester, setVerdictRequester] = useState<"husband" | "wife" | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const botMessageRef = useRef<{ id: string; text: string } | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const runMediatorRef = useRef<(msgs: Message[], verdict: boolean) => Promise<void>>(() => Promise.resolve());

  // Assign role on mount and track last room
  useEffect(() => {
    const urlRole = searchParams.get("role");
    const role = getOrAssignRole(roomId, urlRole);
    setMyRole(role);
    localStorage.setItem("last_room", roomId);
  }, [roomId, searchParams]);

  // Track presence whenever role is set
  useEffect(() => {
    if (myRole && channelRef.current) {
      channelRef.current.track({ role: myRole });
    }
  }, [myRole]);

  // Keep refs in sync
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { runMediatorRef.current = runMediator; });

  // Load existing messages and subscribe to new ones
  useEffect(() => {
    // Load existing messages
    supabase
      .from("messages")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (error) console.error("Load error:", error);
        if (data) setMessages(data.map(dbToMessage));
      });

    // Subscribe to new messages
    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        (payload) => {
          console.log("Realtime INSERT:", payload.new);
          const incoming = dbToMessage(payload.new as DbMessage);
          if (botMessageRef.current && incoming.role === "bot") return;
          setMessages((prev) => {
            if (prev.find((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const updated = dbToMessage(payload.new as DbMessage);
          setMessages((prev) => prev.map((m) => m.id === updated.id ? updated : m));
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        () => { setMessages([]); }
      )
      .on("broadcast", { event: "verdict_request" }, ({ payload }) => {
        setVerdictRequester(payload.by);
        setVerdictState("receiving");
      })
      .on("broadcast", { event: "verdict_accepted" }, () => {
        setVerdictState("idle");
        setVerdictRequester(null);
        runMediatorRef.current(messagesRef.current, true);
      })
      .on("broadcast", { event: "verdict_declined" }, () => {
        setVerdictState("declined");
        setVerdictRequester(null);
        setTimeout(() => setVerdictState("idle"), 3000);
      })
      .on("broadcast", { event: "new_fight_request" }, () => {
        setNewFightState("receiving");
      })
      .on("broadcast", { event: "new_fight_accepted" }, async () => {
        setNewFightState("idle");
        setSessionEnded(false);
        await supabase.from("messages").delete().eq("room_id", roomId);
        setMessages([]);
      })
      .on("broadcast", { event: "new_fight_declined" }, () => {
        setNewFightState("declined");
        setTimeout(() => setNewFightState("idle"), 3000);
      })
      .on("broadcast", { event: "session_ended" }, () => {
        setSessionEnded(true);
      })
      .on("broadcast", { event: "bot_typing" }, ({ payload }) => {
        setBotTyping(payload.typing);
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{ role: string }>();
        const roles = new Set(Object.values(state).flatMap((s) => s.map((p) => p.role)));
        setTakenRoles(roles);
      })
      .subscribe((status) => console.log("Realtime status:", status));

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [roomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, botTyping]);

  const copyLink = useCallback(() => {
    const oppositeRole = myRole === "husband" ? "wife" : "husband";
    navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}?role=${oppositeRole}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [roomId, myRole]);

  async function saveMessage(role: Role, text: string, verdictWinner?: "husband" | "wife"): Promise<string> {
    const { data, error } = await supabase
      .from("messages")
      .insert({ room_id: roomId, role, text, verdict_winner: verdictWinner ?? null })
      .select("id")
      .single();
    if (error) console.error("Insert error:", error);
    return data?.id ?? crypto.randomUUID();
  }

  async function runMediator(currentMessages: Message[], verdictMode: boolean) {
    if (botTyping) return;
    setBotTyping(true);
    channelRef.current?.send({ type: "broadcast", event: "bot_typing", payload: { typing: true } });

    let botText = "";
    let localBotId = crypto.randomUUID();
    botMessageRef.current = { id: localBotId, text: "" };

    const full = await callMediator(currentMessages, verdictMode, (chunk) => {
      botText += chunk;
      if (!verdictMode && botText.trimStart().startsWith("PASS")) return;

      const displayText = botText.replace(/^RULING:(HUSBAND|WIFE)\n?/i, "").trim();
      if (!displayText) return;

      botMessageRef.current = { id: localBotId, text: displayText };

      setMessages((prev) => {
        const existing = prev.find((m) => m.id === localBotId);
        if (existing) return prev.map((m) => m.id === localBotId ? { ...m, text: displayText } : m);
        return [...prev, { id: localBotId, role: "bot", text: displayText }];
      });
    });

    if (!verdictMode && (full.trim() === "PASS" || full.trim() === "")) {
      setMessages((prev) => prev.filter((m) => m.id !== localBotId));
      botMessageRef.current = null;
      setBotTyping(false);
      return;
    }

    // Persist to Supabase
    const rulingMatch = full.match(/^RULING:(HUSBAND|WIFE)/i);
    const winner = rulingMatch ? (rulingMatch[1].toLowerCase() as "husband" | "wife") : undefined;
    const displayText = full.replace(/^RULING:(HUSBAND|WIFE)\n?/i, "").trim();

    const savedId = await saveMessage("bot", displayText, winner);

    // Replace local temp message with saved one
    setMessages((prev) =>
      prev.map((m) =>
        m.id === localBotId
          ? { ...m, id: savedId, text: displayText, verdict: winner ? { winner } : undefined }
          : m
      )
    );

    botMessageRef.current = null;
    setBotTyping(false);
    channelRef.current?.send({ type: "broadcast", event: "bot_typing", payload: { typing: false } });

    if (winner) {
      setTimeout(() => {
        setSessionEnded(true);
        channelRef.current?.send({ type: "broadcast", event: "session_ended", payload: {} });
      }, 1500);
    }
  }

  async function handleVerdictRequest() {
    if (!channelRef.current || verdictState !== "idle") return;
    setVerdictState("requesting");
    await channelRef.current.send({
      type: "broadcast",
      event: "verdict_request",
      payload: { by: myRole },
    });
  }

  async function handleVerdictAccept() {
    if (!channelRef.current) return;
    setVerdictState("idle");
    setVerdictRequester(null);
    await channelRef.current.send({
      type: "broadcast",
      event: "verdict_accepted",
      payload: {},
    });
  }

  async function handleVerdictDecline() {
    if (!channelRef.current) return;
    setVerdictState("idle");
    setVerdictRequester(null);
    await channelRef.current.send({
      type: "broadcast",
      event: "verdict_declined",
      payload: {},
    });
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || botTyping || !myRole) return;
    setInput("");

    const id = await saveMessage(myRole, text);
    const newMessage: Message = { id, role: myRole, text };
    const updated = [...messages, newMessage];
    setMessages(updated);

    if (updated.filter((m) => m.role !== "bot").length >= 2) {
      await runMediator(updated, false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const humanMessages = messages.filter((m) => m.role !== "bot");

  return (
    <div className="relative flex flex-col h-screen bg-slate-50">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 bg-slate-900 border-b border-slate-700 shadow-sm">
        <div className="flex items-center gap-3">
          <div>
            <a href="/" className="text-lg font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-rose-400 hover:opacity-80 transition-opacity">
              Fair Fight
            </a>
            <button
              onClick={copyLink}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              <span className="font-mono tracking-widest">{roomId}</span>
              <span>{copied ? "✓ Copied" : "Copy link"}</span>
            </button>
          </div>
          <button
            onClick={async () => {
              if (!channelRef.current || newFightState !== "idle") return;
              setNewFightState("requesting");
              await channelRef.current.send({ type: "broadcast", event: "new_fight_request", payload: {} });
            }}
            disabled={newFightState !== "idle"}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors disabled:cursor-not-allowed ${
              newFightState === "declined"
                ? "bg-red-900/40 text-red-400 border border-red-700"
                : newFightState === "requesting"
                ? "border border-slate-600 text-slate-500"
                : "border border-slate-600 text-slate-300 hover:bg-slate-700"
            }`}
          >
            {newFightState === "requesting" ? "Waiting..." : newFightState === "declined" ? "They said not yet" : "New Fight"}
          </button>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleVerdictRequest}
            disabled={botTyping || humanMessages.length < 2 || verdictState !== "idle"}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg disabled:cursor-not-allowed transition-colors ${
              humanMessages.length < 2 ? "invisible" : ""
            } ${
              verdictState === "declined"
                ? "bg-red-100 text-red-700 border border-red-200"
                : "bg-slate-700 text-white hover:bg-slate-600 disabled:opacity-40"
            }`}
          >
            {verdictState === "requesting" ? "Waiting..." : verdictState === "declined" ? "They said not yet" : "Skip to Verdict"}
          </button>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-400" />
            <span className="text-xs text-slate-400">Live</span>
          </div>
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto flex flex-col">
        {/* Column headers */}
        <div className="flex sticky top-0 z-10 border-b border-slate-200">
          <div className="flex-1 flex flex-col items-center gap-1 bg-blue-50 py-3">
            <svg viewBox="0 0 24 24" className="w-8 h-8 fill-blue-300" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="5" r="3.5" />
              <path d="M9 10h6l1 5h-2l-.5 6h-3L10 15H8l1-5z" />
            </svg>
            <span className="text-xs font-semibold text-blue-700">Husband</span>
          </div>
          <div className="w-px bg-slate-200" />
          <div className="flex-1 flex flex-col items-center gap-1 bg-rose-50 py-3">
            <svg viewBox="0 0 24 24" className="w-8 h-8 fill-rose-300" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="5" r="3.5" />
              <path d="M9 10h6l.5 4H17l-2 7h-2l-.5-4h-1l-.5 4H9L7 14h1.5L9 10z" />
            </svg>
            <span className="text-xs font-semibold text-rose-700">Wife</span>
          </div>
        </div>

        {messages.length === 0 && (
          <p className="text-center text-slate-400 text-sm mt-12 px-4">
            Start the conversation. Dr. Phil will step in when needed.
          </p>
        )}

        {messages.map((msg) => {
          if (msg.role === "bot" && msg.verdict) {
            return (
              <div key={msg.id} className="flex justify-center px-4 py-3 border-b border-slate-100 bg-amber-50/40">
                <VerdictCard text={msg.text} winner={msg.verdict.winner} />
              </div>
            );
          }

          if (msg.role === "bot") {
            return (
              <div key={msg.id} className="flex flex-col items-center gap-1 px-4 py-3 border-b border-slate-100 bg-amber-50/40">
                <div className="flex items-center gap-1.5">
                  <DrPhilIcon className="w-5 h-5 fill-amber-500" />
                  <span className="text-xs font-medium text-amber-700">Dr. Phil</span>
                </div>
                <div className="max-w-sm w-full px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm leading-relaxed text-center italic">
                  {msg.text}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex border-b border-slate-100">
              <div className="flex-1 bg-blue-50/30 px-3 py-2.5">
                {msg.role === "husband" && (
                  <div className="bg-blue-100 text-blue-900 px-3 py-2 rounded-xl text-sm leading-relaxed">
                    {msg.text}
                  </div>
                )}
              </div>
              <div className="w-px bg-slate-200" />
              <div className="flex-1 bg-rose-50/30 px-3 py-2.5">
                {msg.role === "wife" && (
                  <div className="bg-rose-100 text-rose-900 px-3 py-2 rounded-xl text-sm leading-relaxed">
                    {msg.text}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {botTyping && (
          <div className="flex flex-col items-center gap-1 px-4 py-3 border-b border-slate-100 bg-amber-50/40">
            <div className="flex items-center gap-1.5">
              <DrPhilIcon className="w-5 h-5 fill-amber-500" />
              <span className="text-xs font-medium text-amber-700">Dr. Phil</span>
            </div>
            <div className="px-4 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 text-sm">
              <span className="animate-pulse">thinking...</span>
            </div>
          </div>
        )}

        <div className="flex flex-1">
          <div className="flex-1 bg-blue-50/30" />
          <div className="w-px bg-slate-200" />
          <div className="flex-1 bg-rose-50/30" />
        </div>

        <div ref={bottomRef} />
      </div>

      {/* New Fight receiving overlay */}
      {newFightState === "receiving" && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-10">
          <div className="bg-white rounded-2xl shadow-xl px-6 py-5 max-w-sm w-full mx-4 text-center">
            <p className="text-slate-800 font-semibold mb-1">Start a new fight?</p>
            <p className="text-slate-500 text-sm mb-5">The other person wants to clear this conversation and start fresh.</p>
            <div className="flex gap-3">
              <button
                onClick={async () => {
                  setNewFightState("idle");
                  await channelRef.current?.send({ type: "broadcast", event: "new_fight_declined", payload: {} });
                }}
                className="flex-1 py-2 border border-slate-300 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
              >
                Not yet
              </button>
              <button
                onClick={async () => {
                  setNewFightState("idle");
                  setSessionEnded(false);
                  await channelRef.current?.send({ type: "broadcast", event: "new_fight_accepted", payload: {} });
                  await supabase.from("messages").delete().eq("room_id", roomId);
                  setMessages([]);
                }}
                className="flex-1 py-2 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 transition-colors"
              >
                Let&apos;s go
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session ended overlay */}
      {sessionEnded && (() => {
        const verdictMsg = [...messages].reverse().find((m) => m.role === "bot" && m.verdict);
        const winner = verdictMsg?.verdict?.winner;
        const loser = winner === "husband" ? "wife" : "husband";
        return (
          <div className="absolute inset-0 bg-slate-900/80 flex items-center justify-center z-20 overflow-y-auto py-6">
            <div className="bg-white rounded-2xl shadow-2xl px-8 py-8 max-w-sm w-full mx-4 text-center">
              <DrPhilIcon className="w-14 h-14 fill-amber-500 mx-auto mb-4" />
              <p className="text-slate-800 font-black text-xl mb-1">Case closed.</p>
              <p className="text-slate-500 text-sm mb-5">I&apos;ve resolved your issue. The truth has been spoken.</p>

              {winner && (
                <div className="mb-6">
                  <div className="flex gap-2 mb-4">
                    <span className="flex-1 py-2 rounded-xl font-bold text-sm bg-green-100 text-green-800 border border-green-300 capitalize">
                      {winner} ✓ Right
                    </span>
                    <span className="flex-1 py-2 rounded-xl font-bold text-sm bg-red-100 text-red-800 border border-red-300 capitalize">
                      {loser} ✗ Wrong
                    </span>
                  </div>
                  {verdictMsg && (
                    <p className="text-amber-900 text-sm italic leading-relaxed bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                      &ldquo;{verdictMsg.text}&rdquo;
                    </p>
                  )}
                </div>
              )}

              {newFightState === "receiving" ? (
                <>
                  <p className="text-slate-800 font-semibold text-sm mb-5">The other person wants to go again. Are you in?</p>
                  <div className="flex gap-3">
                    <button
                      onClick={async () => {
                        setNewFightState("idle");
                        await channelRef.current?.send({ type: "broadcast", event: "new_fight_declined", payload: {} });
                      }}
                      className="flex-1 py-2.5 border border-slate-300 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
                    >
                      Not yet
                    </button>
                    <button
                      onClick={async () => {
                        setNewFightState("idle");
                        setSessionEnded(false);
                        await channelRef.current?.send({ type: "broadcast", event: "new_fight_accepted", payload: {} });
                        await supabase.from("messages").delete().eq("room_id", roomId);
                        setMessages([]);
                      }}
                      className="flex-1 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-medium hover:bg-slate-700 transition-colors"
                    >
                      Let&apos;s go
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-slate-500 text-sm mb-5">Would you like to have another argument?</p>
                  <div className="flex flex-col gap-3">
                    <button
                      onClick={async () => {
                        if (!channelRef.current || newFightState !== "idle") return;
                        setNewFightState("requesting");
                        await channelRef.current.send({ type: "broadcast", event: "new_fight_request", payload: {} });
                      }}
                      disabled={newFightState === "requesting"}
                      className="w-full py-3 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-700 transition-colors disabled:opacity-50"
                    >
                      {newFightState === "requesting" ? "Waiting for them..." : "Yes, let\u2019s go again"}
                    </button>
                    <a
                      href="/"
                      className="w-full py-3 border border-slate-200 text-slate-500 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors block"
                    >
                      No, we&apos;re good
                    </a>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Verdict request overlay */}
      {verdictState === "receiving" && verdictRequester && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-10">
          <div className="bg-white rounded-2xl shadow-xl px-6 py-5 max-w-sm w-full mx-4 text-center">
            <p className="text-slate-800 font-semibold mb-1">Skip to Verdict?</p>
            <p className="text-slate-500 text-sm mb-5">
              <span className="capitalize">{verdictRequester}</span> wants Dr. Phil to deliver a final ruling now.
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleVerdictDecline}
                className="flex-1 py-2 border border-slate-300 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
              >
                Not yet
              </button>
              <button
                onClick={handleVerdictAccept}
                className="flex-1 py-2 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 transition-colors"
              >
                Yes, let&apos;s go
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Role picker overlay — shown when no role assigned */}
      {myRole === null && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-20">
          <div className="bg-white rounded-2xl shadow-xl px-6 py-5 max-w-sm w-full mx-4 text-center">
            <p className="text-slate-800 font-semibold mb-1">Who are you?</p>
            <p className="text-slate-500 text-sm mb-5">
              {takenRoles.size > 0 ? "The other role is already taken." : "Pick your role to join the session."}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => { localStorage.setItem(`role_${roomId}`, "husband"); setMyRole("husband"); }}
                disabled={takenRoles.has("husband")}
                className="flex-1 py-2 bg-blue-100 text-blue-800 rounded-xl text-sm font-medium hover:bg-blue-200 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Husband
              </button>
              <button
                onClick={() => { localStorage.setItem(`role_${roomId}`, "wife"); setMyRole("wife"); }}
                disabled={takenRoles.has("wife")}
                className="flex-1 py-2 bg-rose-100 text-rose-800 rounded-xl text-sm font-medium hover:bg-rose-200 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Wife
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Input */}
      <div className="border-t border-slate-200 bg-white px-4 py-3 space-y-2 mb-[100px]">
        <div className={`text-center text-xs font-medium py-1 rounded-lg ${
          myRole === "husband" ? "bg-blue-100 text-blue-800" : myRole === "wife" ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-400"
        }`}>
          {myRole ? `Speaking as ${myRole.charAt(0).toUpperCase() + myRole.slice(1)}` : "Joining..."}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={botTyping || !myRole}
            placeholder={botTyping ? "Dr. Phil is thinking..." : `Speaking as ${myRole ?? "..."}...`}
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 bg-white disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || botTyping}
            className="px-4 py-2.5 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
